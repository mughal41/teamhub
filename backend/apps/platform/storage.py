"""Async private object storage adapter (S3-compatible HTTP or local dev sandbox)."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import quote

import httpx
from django.conf import settings


class StorageError(RuntimeError):
    """Raised when private object storage fails closed."""


def _sandbox_root() -> Path:
    root = Path(
        os.environ.get(
            "TEAMHUB_LOCAL_STORAGE_DIR",
            str(settings.BASE_DIR / ".local_s3_sandbox"),
        )
    ).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _safe_key(object_key: str) -> str:
    clean = object_key.lstrip("/")
    if not clean or ".." in Path(clean).parts or "\x00" in clean:
        raise StorageError("Invalid storage object key.")
    return clean


def _storage_mode() -> str:
    return os.environ.get("TEAMHUB_STORAGE_BACKEND", "local").lower()


def _s3_config() -> tuple[str, str, str, str, str]:
    endpoint = os.environ.get("TEAMHUB_S3_ENDPOINT", "http://127.0.0.1:9000").rstrip("/")
    bucket = os.environ.get("TEAMHUB_S3_BUCKET", "teamhub-private")
    region = os.environ.get("TEAMHUB_S3_REGION", "us-east-1")
    access_key = os.environ.get("TEAMHUB_S3_ACCESS_KEY", "teamhub_s3_dev")
    secret_key = os.environ.get("TEAMHUB_S3_SECRET_KEY", "teamhub_s3_dev_secret")
    return endpoint, bucket, region, access_key, secret_key


def default_bucket_name() -> str:
    """Return configured private bucket name."""
    return os.environ.get("TEAMHUB_S3_BUCKET", "teamhub-private")


def _sigv4_headers(
    *,
    method: str,
    endpoint: str,
    path: str,
    payload: bytes,
    region: str,
    access_key: str,
    secret_key: str,
    content_type: str = "",
) -> dict[str, str]:
    now = datetime.now(UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    host = endpoint.split("://", 1)[1].split("/", 1)[0]
    payload_hash = hashlib.sha256(payload).hexdigest()

    headers_map: dict[str, str] = {
        "host": host,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    if content_type:
        headers_map["content-type"] = content_type

    signed_keys = sorted(headers_map)
    canonical_headers = "".join(f"{k}:{headers_map[k]}\n" for k in signed_keys)
    signed_headers = ";".join(signed_keys)
    canonical_request = "\n".join(
        [
            method,
            quote(path, safe="/-_.~"),
            "",
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )

    def _sign(key: bytes, msg: str) -> bytes:
        return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

    k_date = _sign(f"AWS4{secret_key}".encode(), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, "s3")
    k_signing = _sign(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    out = {k: v for k, v in headers_map.items() if k != "host"}
    out["Authorization"] = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    return out


async def put_private_object(
    *,
    object_key: str,
    data: bytes,
    content_type: str,
) -> None:
    """Persist bytes into private object storage (async S3 HTTP or bounded local sandbox)."""
    key = _safe_key(object_key)
    if _storage_mode() == "s3":
        endpoint, bucket, region, access_key, secret_key = _s3_config()
        async with httpx.AsyncClient(timeout=10.0) as client:
            bucket_path = f"/{bucket}"
            b_headers = _sigv4_headers(
                method="PUT",
                endpoint=endpoint,
                path=bucket_path,
                payload=b"",
                region=region,
                access_key=access_key,
                secret_key=secret_key,
            )
            await client.put(f"{endpoint}{bucket_path}", headers=b_headers)
            obj_path = f"/{bucket}/{key}"
            headers = _sigv4_headers(
                method="PUT",
                endpoint=endpoint,
                path=obj_path,
                payload=data,
                region=region,
                access_key=access_key,
                secret_key=secret_key,
                content_type=content_type,
            )
            resp = await client.put(f"{endpoint}{obj_path}", content=data, headers=headers)
            if resp.status_code not in (200, 201, 204):
                raise StorageError(f"S3 PUT failed with status {resp.status_code}.")
        return

    target = (_sandbox_root() / key).resolve()
    if _sandbox_root() not in target.parents:
        raise StorageError("Invalid local storage path.")

    def _write_sync() -> None:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    await asyncio.to_thread(_write_sync)


async def get_private_object(*, object_key: str) -> bytes:
    """Retrieve bytes from private object storage without blocking the event loop."""
    key = _safe_key(object_key)
    if _storage_mode() == "s3":
        endpoint, bucket, region, access_key, secret_key = _s3_config()
        obj_path = f"/{bucket}/{key}"
        headers = _sigv4_headers(
            method="GET",
            endpoint=endpoint,
            path=obj_path,
            payload=b"",
            region=region,
            access_key=access_key,
            secret_key=secret_key,
        )
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{endpoint}{obj_path}", headers=headers)
            if resp.status_code != 200:
                raise StorageError(f"S3 GET failed with status {resp.status_code}.")
            return resp.content

    target = (_sandbox_root() / key).resolve()
    if _sandbox_root() not in target.parents or not target.exists():
        raise StorageError("Stored object not found.")
    return await asyncio.to_thread(target.read_bytes)


async def copy_private_object(*, source_key: str, dest_key: str, content_type: str) -> None:
    """Promote object from quarantine prefix to clean private prefix."""
    data = await get_private_object(object_key=source_key)
    await put_private_object(object_key=dest_key, data=data, content_type=content_type)
    await delete_private_object(object_key=source_key)


async def delete_private_object(*, object_key: str) -> None:
    """Delete an object from private storage."""
    key = _safe_key(object_key)
    if _storage_mode() == "s3":
        endpoint, bucket, region, access_key, secret_key = _s3_config()
        obj_path = f"/{bucket}/{key}"
        headers = _sigv4_headers(
            method="DELETE",
            endpoint=endpoint,
            path=obj_path,
            payload=b"",
            region=region,
            access_key=access_key,
            secret_key=secret_key,
        )
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.delete(f"{endpoint}{obj_path}", headers=headers)
        return

    target = (_sandbox_root() / key).resolve()
    if _sandbox_root() in target.parents and target.exists():
        await asyncio.to_thread(target.unlink)
