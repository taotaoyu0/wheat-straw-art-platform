// One call site for the wheat-straw /api/v1 surface.
//
// What this replaces in the copy-paste version of this recipe:
//   - `if (!res.ok) throw new Error('HTTP ' + res.status)` throws away the whole point of this API:
//     every failure reply carries a dictionary KEY (`logistics.errors.invalidFormat`), and those keys
//     are what lets the page answer in the visitor's own language. Parse the body before deciding.
//   - `Content-Type: application/json` on a GET makes it a non-simple request, so the browser fires an
//     OPTIONS preflight for a request that has no body. Send that header only when there is one.
//   - Retry-After is invisible to a cross-origin fetch unless the server lists it in
//     Access-Control-Expose-Headers. The backend does, so read both the header and the body field.
//
// Imports are relative so this folder is self-contained. If you split these files across lib/, types/
// and services/, change './types' to your alias (e.g. '@/types/track') in each import line.

import type { ApiError } from './types';

const BASE_URL = process.env.NEXT_PUBLIC_WSA_API_URL ?? 'http://127.0.0.1:3000';

export class ApiFailure extends Error {
  readonly status: number;
  /** dictionary key, e.g. 'common.rateLimited' - render it, never show it raw */
  readonly key: string;
  readonly field: string | null;
  readonly errors: { field: string; messageKey: string }[] | null;
  readonly retryAfterMs: number | null;

  constructor(status: number, payload: ApiError | null, retryAfterHeader: string | null) {
    super(payload?.error ?? `http.${status}`);
    this.name = 'ApiFailure';
    this.status = status;
    this.key = payload?.error ?? `http.${status}`;
    this.field = payload?.field ?? null;
    this.errors = payload?.errors ?? null;
    this.retryAfterMs =
      payload?.retryAfterMs ?? (retryAfterHeader ? Number(retryAfterHeader) * 1000 : null);
  }

  /** too many refusals within the endpoint group's 5-minute window */
  get throttled(): boolean {
    return this.status === 429;
  }

  /** the visitor can fix these by changing the input; retrying them only burns the throttle window */
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500;
  }
}

export async function api<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = 'GET', body, signal } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    // 'same-origin' is the default and is right: this API takes no cross-origin credentials, and the
    // backend never sends Access-Control-Allow-Credentials.
  });

  // A failure still has a JSON body worth reading, so parse before branching.
  const payload = (await res.json().catch(() => null)) as unknown;

  if (!res.ok) throw new ApiFailure(res.status, payload as ApiError | null, res.headers.get('Retry-After'));
  return payload as T;
}

/**
 * Renders an ApiFailure with the page's own dictionary. `t` is the app's translator (next-intl's
 * useTranslations, or a plain lookup over the copied subtrees).
 */
export function describeFailure(failure: unknown, t: (key: string) => string): string {
  if (failure instanceof ApiFailure) {
    if (failure.throttled) {
      const minutes = failure.retryAfterMs ? Math.ceil(failure.retryAfterMs / 60000) : null;
      return minutes ? `${t(failure.key)} (${minutes} min)` : t(failure.key);
    }
    if (failure.errors?.length) return t(failure.errors[0].messageKey);
    return t(failure.key);
  }
  // A network-level failure never had a reply to read.
  return t('common.serverError');
}
