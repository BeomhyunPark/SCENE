import { announceLocked, countsAsUse, noteActivity } from "./operatorActivity";
import { ApiError, isApiErrorCode, type ApiErrorCode, type ApiFieldError } from "./errors";
import { noteMockResponse } from "./mockNotice";

const CSRF_COOKIE = "XSRF-TOKEN";
const CSRF_HEADER = "X-XSRF-TOKEN";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const PROBLEM_KEYS = new Set([
  "type",
  "title",
  "status",
  "detail",
  "code",
  "traceId",
  "errors",
]);

export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiRequestOptions = {
  method?: ApiMethod;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** Extra request headers, such as `Idempotency-Key`. Accept, Content-Type and CSRF stay set here. */
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export async function apiRequest<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  const method = options?.method ?? "GET";
  const url = new URL(path, window.location.origin);
  if (options?.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers = new Headers(options?.headers);
  headers.set("Accept", "application/json");
  let body: string | undefined;
  if (options?.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  if (MUTATING.has(method)) {
    headers.set(CSRF_HEADER, ensureCsrfToken());
  }
  if (countsAsUse(method, url.pathname)) noteActivity();

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      credentials: "include",
      signal: options?.signal,
    });
  } catch {
    throw new ApiError({ status: 0, code: "NETWORK_ERROR" });
  }

  noteMockResponse(response.headers);

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (response.ok && response.status === 200 && text.length === 0) {
    return undefined as T;
  }
  if (response.ok) {
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError({ status: response.status, code: "UNEXPECTED" });
    }
  }

  throw problemError(response.status, text);
}

/** A file response: the bytes and the name from `Content-Disposition`, if the server sent one. */
export type ApiFile = { blob: Blob; fileName: string | null };

/**
 * A request whose success body is a file, such as the applicant CSV. CSRF and session work as in
 * `apiRequest`; a failure is the same problem `ApiError`.
 */
export async function apiDownload(
  path: string,
  options?: { method?: ApiMethod; body?: unknown; signal?: AbortSignal },
): Promise<ApiFile> {
  const method = options?.method ?? "GET";
  const headers = new Headers();
  headers.set("Accept", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/csv, application/problem+json");
  if (options?.body !== undefined) headers.set("Content-Type", "application/json");
  if (MUTATING.has(method)) {
    headers.set(CSRF_HEADER, ensureCsrfToken());
  }
  let response: Response;
  try {
    response = await fetch(new URL(path, window.location.origin), {
      method,
      headers,
      credentials: "include",
      body: options?.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options?.signal,
    });
  } catch {
    throw new ApiError({ status: 0, code: "NETWORK_ERROR" });
  }
  noteMockResponse(response.headers);
  if (!response.ok) {
    throw problemError(response.status, await response.text());
  }
  return { blob: await response.blob(), fileName: fileNameFrom(response.headers.get("Content-Disposition")) };
}

/** A file the app itself ships (a font, a color table), as bytes. Not an API call: no session, no error body. */
export async function assetBytes(url: string, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`asset ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export type ApiEvent = { event: string; data: unknown };

/**
 * A request answered with server-sent events: `onEvent` gets each one as it arrives, and the promise
 * settles when the response ends. CSRF and session work as in `apiRequest`; a refusal is the same
 * problem `ApiError`, and a connection lost midway is NETWORK_ERROR.
 */
export async function apiEvents(
  path: string,
  onEvent: (event: ApiEvent) => void,
  options?: { method?: ApiMethod; body?: unknown; signal?: AbortSignal },
): Promise<void> {
  const method = options?.method ?? "GET";
  const headers = new Headers();
  headers.set("Accept", "text/event-stream, application/problem+json");
  if (options?.body !== undefined) headers.set("Content-Type", "application/json");
  if (MUTATING.has(method)) {
    headers.set(CSRF_HEADER, ensureCsrfToken());
  }
  let response: Response;
  try {
    response = await fetch(new URL(path, window.location.origin), {
      method,
      headers,
      body: options?.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "include",
      signal: options?.signal,
    });
  } catch {
    throw new ApiError({ status: 0, code: "NETWORK_ERROR" });
  }
  noteMockResponse(response.headers);
  if (!response.ok) {
    throw problemError(response.status, await response.text());
  }
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let waiting = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      throw new ApiError({ status: 0, code: "NETWORK_ERROR" });
    }
    if (chunk.done) return;
    waiting += decoder.decode(chunk.value, { stream: true });
    // A blank line ends an event; what follows the last one is not whole yet.
    const blocks = waiting.split("\n\n");
    waiting = blocks.pop() ?? "";
    for (const block of blocks) {
      const lines = block.split("\n");
      const field = (name: string) => lines.find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2);
      onEvent({ event: field("event") ?? "message", data: parseJson(field("data") ?? "") });
    }
  }
}

/** `filename*=UTF-8''…` first, then a plain `filename="…"`. */
export function fileNameFrom(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ""));
    } catch {
      // fall through to the plain name
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"/i.exec(header) ?? /filename\s*=\s*([^;]+)/i.exec(header);
  return plain ? plain[1].trim() : null;
}

function ensureCsrfToken(): string {
  const existing = readCookie(CSRF_COOKIE);
  if (existing) {
    return existing;
  }
  const token = crypto.randomUUID();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CSRF_COOKIE}=${token}; Path=/; SameSite=Lax${secure}`;
  return token;
}

function readCookie(name: string): string | undefined {
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf("=");
    if (separator === -1 || trimmed.slice(0, separator) !== name) {
      continue;
    }
    const value = trimmed.slice(separator + 1);
    return value.length > 0 ? value : undefined;
  }
  return undefined;
}

function problemError(status: number, text: string): ApiError {
  const body = parseJson(text);
  const record = isRecord(body) ? body : undefined;
  const code = codeFrom(record);
  const errors = parseErrors(record?.errors);
  const extensions: Record<string, unknown> = {};
  if (record) {
    for (const [key, value] of Object.entries(record)) {
      if (!PROBLEM_KEYS.has(key)) {
        extensions[key] = value;
      }
    }
  }
  if (code === "OPERATOR_LOCKED") announceLocked();
  return new ApiError({
    status,
    code,
    title: stringField(record?.title),
    detail: stringField(record?.detail),
    traceId: stringField(record?.traceId),
    errors,
    extensions,
  });
}

/** Missing or unknown `code` is UNEXPECTED. A 5xx problem omits `code`. */
function codeFrom(record: Record<string, unknown> | undefined): ApiErrorCode {
  if (isApiErrorCode(record?.code)) {
    return record.code;
  }
  return "UNEXPECTED";
}

function parseErrors(value: unknown): ApiFieldError[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const errors: ApiFieldError[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.field !== "string" || item.field.length === 0) {
      continue;
    }
    const error: ApiFieldError = { field: item.field };
    if (typeof item.code === "string") {
      error.code = item.code;
    }
    if (typeof item.message === "string") {
      error.message = item.message;
    }
    errors.push(error);
  }
  return errors.length > 0 ? errors : undefined;
}

function parseJson(text: string): unknown {
  if (text.length === 0) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
