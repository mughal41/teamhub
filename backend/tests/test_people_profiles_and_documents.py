"""DB-backed tests for Phase 2 contact updates, assignment dates, policy acks, and documents."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import httpx
import pytest

from apps.identity.security import hash_password
from apps.people.services import create_signed_download_token
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.management.commands.run_worker import EICAR_SIGNATURE, run_worker_iteration
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


async def _login(client: httpx.AsyncClient, email: str, password: str) -> dict[str, str]:
    csrf = await obtain_csrf_header(client)
    resp = await client.post(
        "/api/v1/auth/login",
        headers=csrf,
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200
    return await obtain_csrf_header(client)


@pytest.mark.asyncio
async def test_contact_update_allowlist_and_optimistic_concurrency() -> None:
    """Allowlisted contact updates succeed with If-Match; unknown/job fields and stale tags fail."""
    org_id = uuid.uuid4()
    uid = uuid.uuid4()
    mem_id = uuid.uuid4()
    emp_id = uuid.uuid4()
    email = f"contact+{org_id.hex[:5]}@example.com"
    pw = "ContactPass!12"
    pw_hash = await hash_password(pw)

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Contact Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"con-{org_id.hex[:5]}"),
                )
                vers = await seed_default_role_templates(conn, org_id)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, "
                    "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Contact User', %s, true, false, '', now(), now())",
                    (uid, email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (mem_id, org_id, uid),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                    "CURRENT_DATE, now())",
                    (uuid.uuid4(), org_id, mem_id, vers["employee"]),
                )
                await conn.execute(
                    "INSERT INTO people_employee "
                    "(id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, work_model, "
                    "employment_type, status, hire_date, location, version, "
                    "created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'EMP-C01', 'Contact User', '', %s, 'Analyst', 'onsite', "
                    "'full_time', 'active', '2026-01-01', 'NYC', 1, now(), now())",
                    (emp_id, org_id, mem_id, email),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await _login(client, email, pw)
            me_prof = await client.get(f"/api/v1/orgs/{org_id}/me/profile")
            assert me_prof.status_code == 200
            ver = me_prof.json()["contact"]["version"]

            # Unknown/privileged field blocked with 422
            bad_field = await client.patch(
                f"/api/v1/orgs/{org_id}/me/profile/contact",
                headers={**csrf, "If-Match": str(ver)},
                json={"job_title": "CEO", "phone": "+1-555-0000"},
            )
            assert bad_field.status_code == 422

            # Valid update succeeds and increments contact version
            ok = await client.patch(
                f"/api/v1/orgs/{org_id}/me/profile/contact",
                headers={**csrf, "If-Match": str(ver)},
                json={
                    "preferred_name": "Connie",
                    "phone": "+1-555-2222",
                    "residential_address": "100 Harbor Blvd",
                },
            )
            assert ok.status_code == 200
            assert ok.json()["version"] == ver + 1

            # Stale If-Match rejected with 412
            stale = await client.patch(
                f"/api/v1/orgs/{org_id}/me/profile/contact",
                headers={**csrf, "If-Match": str(ver)},
                json={"phone": "+1-555-3333"},
            )
            assert stale.status_code == 412
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [uid])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_assignment_dates_and_policy_acknowledgment_workflow() -> None:
    """Verify effective-dated assignment overlap protection, sync, and policy acknowledgments."""
    org_id = uuid.uuid4()
    hr_uid, emp_uid, mgr_uid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    hr_m, emp_m, mgr_m = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    emp_id = uuid.uuid4()
    dept_id = uuid.uuid4()
    team_a, team_b = uuid.uuid4(), uuid.uuid4()
    pw = "AssignPass!12"
    pw_hash = await hash_password(pw)
    hr_email = f"hr+{org_id.hex[:5]}@example.com"
    emp_email = f"emp+{org_id.hex[:5]}@example.com"
    mgr_email = f"mgr+{org_id.hex[:5]}@example.com"

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Assign Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"asn-{org_id.hex[:5]}"),
                )
                vers = await seed_default_role_templates(conn, org_id)
                for uid, em, nm in [
                    (hr_uid, hr_email, "HR"),
                    (emp_uid, emp_email, "Emp"),
                    (mgr_uid, mgr_email, "Mgr"),
                ]:
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, false, '', now(), now())",
                        (uid, em, nm, pw_hash),
                    )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Ops', 'OPS', now(), now())",
                    (dept_id, org_id),
                )
                await conn.execute(
                    "INSERT INTO tenancy_team "
                    "(id, org_id, department_id, name, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'Team A', now(), now()), "
                    "(%s, %s, %s, 'Team B', now(), now())",
                    (team_a, org_id, dept_id, team_b, org_id, dept_id),
                )
                for mid, uid, role_slug in [
                    (hr_m, hr_uid, "hr_manager"),
                    (emp_m, emp_uid, "employee"),
                    (mgr_m, mgr_uid, "senior"),
                ]:
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', false, 1, now(), now())",
                        (mid, org_id, uid),
                    )
                    await conn.execute(
                        "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                        "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                        "CURRENT_DATE, now())",
                        (uuid.uuid4(), org_id, mid, vers[role_slug]),
                    )
                await conn.execute(
                    "INSERT INTO people_employee (id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, department_id, "
                    "primary_team_id, work_model, employment_type, status, hire_date, "
                    "location, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'EMP-AS1', 'Emp Subject', '', %s, 'Junior Eng', %s, %s, "
                    "'onsite', 'full_time', 'active', '2026-01-01', 'HQ', 1, now(), now())",
                    (emp_id, org_id, emp_m, emp_email, dept_id, team_a),
                )
                await conn.execute(
                    "INSERT INTO people_employment (id, org_id, employee_id, employment_type, "
                    "job_title, department_id, team_id, effective_from, change_reason, "
                    "created_at, updated_at) VALUES (%s, %s, %s, 'full_time', 'Junior Eng', "
                    "%s, %s, '2026-01-01', 'Hire', now(), now())",
                    (uuid.uuid4(), org_id, emp_id, dept_id, team_a),
                )
                await conn.execute(
                    "INSERT INTO people_checklist_item (id, org_id, employee_id, item_key, title, "
                    "category, status, waived_reason, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'policy:code_of_conduct', 'Code of Conduct', 'policy', "
                    "'pending', '', now(), now())",
                    (uuid.uuid4(), org_id, emp_id),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Employee cannot alter own assignment
            emp_csrf = await _login(client, emp_email, pw)
            assert (
                await client.post(
                    f"/api/v1/orgs/{org_id}/employees/{emp_id}/assignments",
                    headers=emp_csrf,
                    json={
                        "employment_type": "full_time",
                        "job_title": "VP",
                        "effective_from": "2026-03-01",
                    },
                )
            ).status_code == 403

            # Employee acknowledges policy -> checklist completed
            ack = await client.post(
                f"/api/v1/orgs/{org_id}/policies/acknowledgments",
                headers=emp_csrf,
                json={
                    "policy_code": "code_of_conduct",
                    "policy_title": "Code of Conduct",
                    "policy_version": "1.0",
                },
            )
            assert ack.status_code == 201
            assert ack.json()["already_acknowledged"] is False
            ack2 = await client.post(
                f"/api/v1/orgs/{org_id}/policies/acknowledgments",
                headers=emp_csrf,
                json={
                    "policy_code": "code_of_conduct",
                    "policy_title": "Code of Conduct",
                    "policy_version": "1.0",
                },
            )
            assert ack2.status_code == 200
            assert ack2.json()["already_acknowledged"] is True

            # HR sets effective-dated assignment + invalid/overlap guards
            hr_csrf = await _login(client, hr_email, pw)
            bad_dates = await client.post(
                f"/api/v1/orgs/{org_id}/employees/{emp_id}/assignments",
                headers=hr_csrf,
                json={
                    "employment_type": "full_time",
                    "job_title": "Bad",
                    "effective_from": "2026-04-01",
                    "effective_to": "2026-03-01",
                },
            )
            assert bad_dates.status_code == 422

            self_sup = await client.post(
                f"/api/v1/orgs/{org_id}/employees/{emp_id}/assignments",
                headers=hr_csrf,
                json={
                    "employment_type": "full_time",
                    "job_title": "Self",
                    "manager_membership_id": str(emp_m),
                    "effective_from": "2026-04-01",
                },
            )
            assert self_sup.status_code == 422

            ok_assign = await client.post(
                f"/api/v1/orgs/{org_id}/employees/{emp_id}/assignments",
                headers=hr_csrf,
                json={
                    "employment_type": "full_time",
                    "job_title": "Platform Engineer",
                    "department_id": str(dept_id),
                    "team_id": str(team_b),
                    "manager_membership_id": str(mgr_m),
                    "effective_from": "2026-04-01",
                    "change_reason": "Team rotation",
                },
            )
            assert ok_assign.status_code == 201
            assert ok_assign.json()["applied_immediately"] is True

            # Closed [2026-01-01..2026-03-31] interval rejects overlap with 409
            overlap = await client.post(
                f"/api/v1/orgs/{org_id}/employees/{emp_id}/assignments",
                headers=hr_csrf,
                json={
                    "employment_type": "full_time",
                    "job_title": "Overlap",
                    "effective_from": "2026-02-01",
                    "effective_to": "2026-03-15",
                },
            )
            assert overlap.status_code == 409

            # Verify Senior now sees emp_id in directory because supervision synced atomically!
            await _login(client, mgr_email, pw)
            sen_dir = await client.get(f"/api/v1/orgs/{org_id}/employees")
            assert sen_dir.status_code == 200
            assert str(emp_id) in {i["id"] for i in sen_dir.json()["items"]}
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [hr_uid, emp_uid, mgr_uid])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_upload_quarantine_and_document_download_lifecycle() -> None:
    """Verify quarantine before scan, EICAR rejection, clean promotion, expiry, and revocation."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    uid_a, uid_b = uuid.uuid4(), uuid.uuid4()
    mem_a, mem_b = uuid.uuid4(), uuid.uuid4()
    emp_a = uuid.uuid4()
    pw = "DocQuarantine!1"
    pw_hash = await hash_password(pw)
    email_a = f"doca+{org_a.hex[:5]}@example.com"
    email_b = f"docb+{org_b.hex[:5]}@example.com"

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                for oid, slug in [(org_a, f"da-{org_a.hex[:5]}"), (org_b, f"db-{org_b.hex[:5]}")]:
                    await conn.execute(
                        "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                        "created_at, updated_at) VALUES (%s, %s, 'Doc Org', 'active', 'UTC', "
                        "now(), now())",
                        (oid, slug),
                    )
                va = await seed_default_role_templates(conn, org_a)
                vb = await seed_default_role_templates(conn, org_b)
                for uid, em in [(uid_a, email_a), (uid_b, email_b)]:
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, 'Doc Owner', %s, true, false, '', now(), now())",
                        (uid, em, pw_hash),
                    )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (mem_a, org_a, uid_a),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                    "CURRENT_DATE, now())",
                    (uuid.uuid4(), org_a, mem_a, va["employee"]),
                )
                await conn.execute(
                    "INSERT INTO people_employee "
                    "(id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, work_model, "
                    "employment_type, status, hire_date, location, version, "
                    "created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'EMP-DOC1', 'Doc Owner', '', %s, 'Engineer', 'remote', "
                    "'full_time', 'active', '2026-01-01', 'HQ', 1, now(), now())",
                    (emp_a, org_a, mem_a, email_a),
                )
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (mem_b, org_b, uid_b),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                    "CURRENT_DATE, now())",
                    (uuid.uuid4(), org_b, mem_b, vb["hr_manager"]),
                )

        clean_pdf = b"%PDF-1.4\n%TeamHub Synthetic Document\n%%EOF\n"
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf_a = await _login(client, email_a, pw)

            # Disallowed executable MIME blocked
            bad_mime = await client.post(
                f"/api/v1/orgs/{org_a}/files/uploads",
                headers=csrf_a,
                json={
                    "original_filename": "evil.sh",
                    "content_type": "application/x-sh",
                    "size_bytes": 128,
                    "title": "Bad File",
                },
            )
            assert bad_mime.status_code == 422

            # Clean upload reservation -> quarantine upload -> download blocked until scanned
            init = await client.post(
                f"/api/v1/orgs/{org_a}/files/uploads",
                headers=csrf_a,
                json={
                    "original_filename": "passport.pdf",
                    "content_type": "application/pdf",
                    "size_bytes": len(clean_pdf),
                    "title": "Passport Scan",
                    "category": "identity",
                    "visibility": "private",
                    "expires_on": (date.today() + timedelta(days=90)).isoformat(),
                },
            )
            assert init.status_code == 201
            doc_id = init.json()["document_id"]

            put_res = await client.put(
                init.json()["upload_url"],
                headers={**csrf_a, "Content-Type": "application/pdf"},
                content=clean_pdf,
            )
            assert put_res.status_code == 200
            assert put_res.json()["status"] == "quarantined"

            comp = await client.post(
                init.json()["complete_url"], headers=csrf_a, json={"trigger_scan": True}
            )
            assert comp.status_code == 202

            # Before scan completes, download MUST fail with 409 document_quarantined
            blocked_dl = await client.get(f"/api/v1/orgs/{org_a}/documents/{doc_id}/download")
            assert blocked_dl.status_code == 409

            # Infected file scenario via worker EICAR detection
            bad_init = await client.post(
                f"/api/v1/orgs/{org_a}/files/uploads",
                headers=csrf_a,
                json={
                    "original_filename": "eicar.pdf",
                    "content_type": "application/pdf",
                    "size_bytes": len(EICAR_SIGNATURE),
                    "title": "Infected Sample",
                    "category": "contracts",
                },
            )
            bad_doc = bad_init.json()["document_id"]
            await client.put(
                bad_init.json()["upload_url"],
                headers={**csrf_a, "Content-Type": "application/pdf"},
                content=EICAR_SIGNATURE,
            )
            await client.post(
                bad_init.json()["complete_url"], headers=csrf_a, json={"trigger_scan": True}
            )

            # Run worker iteration: promotes clean_pdf -> clean, rejects EICAR -> infected
            await run_worker_iteration("doc-scan-worker")

            assert (
                await client.get(f"/api/v1/orgs/{org_a}/documents/{bad_doc}/download")
            ).status_code == 409

            # Clean doc issues short-lived download URL and streams with private/no-store
            dl = await client.get(f"/api/v1/orgs/{org_a}/documents/{doc_id}/download")
            assert dl.status_code == 200
            signed_url = dl.json()["download_url"]
            content = await client.get(signed_url)
            assert content.status_code == 200
            assert content.content == clean_pdf
            assert content.headers["cache-control"] == "private, no-store"

            # Expired signed token rejected with 403
            expired_tok, _ = create_signed_download_token(
                org_id=uuid.UUID(str(org_a)),
                document_id=uuid.UUID(doc_id),
                membership_id=mem_a,
                ttl_seconds=5,
            )
            # Verify explicit timestamp expiry rejection
            exp_bad = await client.get(
                f"/api/v1/orgs/{org_a}/documents/{doc_id}/content",
                params={"token": "1." + expired_tok.split(".", 1)[1]},
            )
            assert exp_bad.status_code == 403

            # Delete removes document
            del_r = await client.delete(f"/api/v1/orgs/{org_a}/documents/{doc_id}", headers=csrf_a)
            assert del_r.status_code == 204
            assert (
                await client.get(f"/api/v1/orgs/{org_a}/documents/{doc_id}/download")
            ).status_code == 404

            # Previously issued signed URL immediately fails after deletion / revocation
            assert (await client.get(signed_url)).status_code == 404

            # Cross-org HR actor gets 404 on org_a bad_doc
            await _login(client, email_b, pw)
            assert (
                await client.get(f"/api/v1/orgs/{org_a}/documents/{bad_doc}/download")
            ).status_code == 404
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], [uid_a, uid_b])
        await close_loop_pools()
