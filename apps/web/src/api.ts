import type { ApiError } from '@quizify/shared';

export class ApiRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(path: string, body?: unknown, method = 'POST'): Promise<Response> {
  if (body === undefined) return fetch(path);
  return fetch(path, {
    method,
    // The API rejects non-JSON writes as a CSRF guard, so every write carries a JSON body.
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// Shared so that several requests failing at once trigger one refresh, not one each.
let refreshing: Promise<boolean> | null = null;

/** GET when `body` is undefined, otherwise send it as JSON (POST unless `method` says otherwise). Throws ApiRequestError on 4xx/5xx. */
export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  let res = await send(path, body, method);
  // The access token lasts 15 minutes; swap the refresh token for a new one and retry once.
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    refreshing ??= send('/api/auth/refresh', {})
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
    if (await refreshing) res = await send(path, body, method);
  }
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(res.status, error?.error ?? `Request failed (${res.status}).`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** A message fit to show the user for any error thrown by `api`. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : 'Could not reach the server.';
}
