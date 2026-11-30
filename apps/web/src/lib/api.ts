import { CSRF_HEADER, type ApiErrorBody, type ErrorCode } from "@lifeos/shared";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | "NETWORK_ERROR",
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string>,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

let csrfToken: string | null = null;
export const setCsrfToken = (t: string | null) => {
  csrfToken = t;
};

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export async function api<T>(
  path: string,
  opts: { method?: Method; body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET" && csrfToken) headers[CSRF_HEADER] = csrfToken;

  // Optional deadline: on a weak mobile connection a request can hang without failing, which would leave the UI stuck.
  const controller = opts.timeoutMs ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller?.signal,
    });
  } catch {
    throw new ApiError("NETWORK_ERROR", "Can't reach the server. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }

  const json = (await res.json().catch(() => null)) as ({ data?: T } & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(
      e?.code ?? "INTERNAL_ERROR",
      e?.message ?? "Something went wrong.",
      res.status,
      e?.fields,
      e?.requestId,
    );
  }
  if (!json || !("data" in json))
    throw new ApiError("INTERNAL_ERROR", "Unexpected response from the server.", res.status);
  return json.data as T;
}

/** Applies server field errors onto a react-hook-form instance; returns true if any were applied. */
export function applyFieldErrors(
  err: unknown,
  setError: (name: never, e: { type: string; message: string }) => void,
): boolean {
  if (err instanceof ApiError && err.fields) {
    for (const [name, message] of Object.entries(err.fields)) {
      setError(name as never, { type: "server", message });
    }
    return true;
  }
  return false;
}
