import type { ApiFieldError, ErrorEnvelope, TokenResponse } from "@/types/api";
import { buildQuery } from "@/lib/query-string";

const API_BASE = (import.meta.env.VITE_API_URL ?? "/api/v1").replace(/\/$/, "");

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let authFailureHandler: (() => void) | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
    requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export interface ApiRequestOptions {
  method?: string;
  json?: unknown;
  body?: BodyInit | null;
  headers?: HeadersInit;
  skipAuthRefresh?: boolean;
  signal?: AbortSignal;
}

const NO_REFRESH_PREFIXES = [
  "/auth/login",
  "/auth/refresh",
  "/auth/setup",
  "/auth/accept-invitation",
];

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthFailureHandler(handler: (() => void) | null): void {
  authFailureHandler = handler;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

async function parseError(response: Response): Promise<ApiError> {
  let payload: ErrorEnvelope | null = null;
  try {
    payload = (await response.json()) as ErrorEnvelope;
  } catch {
    // Non-JSON error response; fall back to the generic HTTP error below.
  }
  if (payload?.error) {
    return new ApiError(
      response.status,
      payload.error.code,
      payload.error.message,
      payload.error.details ?? null,
      payload.error.request_id ?? null,
    );
  }
  return new ApiError(
    response.status,
    "http_error",
    response.statusText || "Request failed",
  );
}

async function fetchOrThrow(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Unable to reach the server. Check your connection and try again.",
    );
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetchOrThrow(apiUrl("/auth/refresh"), {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          // Drain the error body so the browser can complete the request cleanly.
          await response.text().catch(() => undefined);
          return null;
        }
        const data = (await response.json()) as TokenResponse;
        accessToken = data.access_token;
        return accessToken;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function refreshSession(): Promise<string | null> {
  return refreshAccessToken();
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = "GET", json, body, headers: extraHeaders, skipAuthRefresh = false, signal } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const finalBody: BodyInit | null | undefined =
    json !== undefined ? JSON.stringify(json) : body;

  const makeHeaders = (token: string | null): Headers => {
    const headers = new Headers(extraHeaders);
    headers.set("Accept", "application/json");
    if (json !== undefined || (!isFormData && body !== undefined && body !== null)) {
      headers.set("Content-Type", "application/json");
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return headers;
  };

  const send = (token: string | null) =>
    fetchOrThrow(apiUrl(path), {
      method,
      body: finalBody,
      headers: makeHeaders(token),
      credentials: "include",
      signal,
    });

  const noRefresh =
    skipAuthRefresh || NO_REFRESH_PREFIXES.some((prefix) => path.startsWith(prefix));

  let response = await send(accessToken);
  if (response.status === 401 && !noRefresh) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      response = await send(newToken);
    } else {
      accessToken = null;
      authFailureHandler?.();
    }
  }

  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function apiDownload(path: string, params: object = {}): Promise<Blob> {
  const pathWithQuery = `${path}${buildQuery(params)}`;
  const send = (token: string | null) =>
    fetchOrThrow(apiUrl(pathWithQuery), {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });

  let response = await send(accessToken);
  if (response.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      response = await send(newToken);
    } else {
      accessToken = null;
      authFailureHandler?.();
    }
  }
  if (!response.ok) throw await parseError(response);
  return response.blob();
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const details = error.details as { fields?: ApiFieldError[] } | null;
  const result: Record<string, string> = {};
  if (details && Array.isArray(details.fields)) {
    for (const field of details.fields) {
      if (!result[field.field]) result[field.field] = field.message;
    }
  }
  return result;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
