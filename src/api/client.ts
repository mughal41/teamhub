import type { components } from "./generated";

export type ApiErrorPayload = components["schemas"]["ErrorResponse"];

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: Record<string, string[]>;
  readonly requestId: string;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || `Request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.code = payload.code || "api_error";
    this.fieldErrors = payload.field_errors || {};
    this.requestId = payload.request_id || "";
  }
}

const API_BASE = "/api/v1";
const CSRF_COOKIE_NAME = "teamhub_csrf";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const encoded = `${encodeURIComponent(name)}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(encoded)) {
      return decodeURIComponent(trimmed.slice(encoded.length));
    }
  }
  return "";
}

async function ensureCsrfToken(): Promise<string> {
  const existing = readCookie(CSRF_COOKIE_NAME);
  if (existing) return existing;
  const resp = await fetch(`${API_BASE}/auth/csrf`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) {
    throw new Error("Failed to obtain same-origin CSRF token.");
  }
  const data = (await resp.json()) as { csrf_token?: string };
  return data.csrf_token || readCookie(CSRF_COOKIE_NAME);
}

export interface ApiRequestOptions<TBody = unknown> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: TBody;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  ifMatch?: string;
  signal?: AbortSignal;
}

export async function apiRequest<TResponse, TBody = unknown>(
  path: string,
  options: ApiRequestOptions<TBody> = {}
): Promise<TResponse> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers ?? {}),
  };

  if (UNSAFE_METHODS.has(method)) {
    headers["X-CSRFToken"] = await ensureCsrfToken();
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.ifMatch) {
    headers["If-Match"] = options.ifMatch;
  }

  let encodedBody: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    encodedBody = JSON.stringify(options.body);
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: "include",
    headers,
    body: encodedBody,
    signal: options.signal,
  });

  if (resp.status === 204) {
    return undefined as TResponse;
  }

  const text = await resp.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    const errPayload: ApiErrorPayload =
      parsed && typeof parsed === "object" && "code" in parsed
        ? (parsed as ApiErrorPayload)
        : {
            code: "http_error",
            message: resp.statusText || "Request failed.",
            field_errors: {},
            request_id: resp.headers.get("X-Request-ID") || "",
          };
    throw new ApiError(resp.status, errPayload);
  }

  return parsed as TResponse;
}
