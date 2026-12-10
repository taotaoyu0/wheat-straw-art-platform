// TanStack Query hooks over the wheat-straw /api/v1 surface.
//
// The retry policy is not a style choice here: the API counts refusals per visitor and per endpoint
// group (20 per 5 minutes), and a 422 is a refusal. Retrying a bad tracking number three times, twice,
// on a mistyped input, is six of your twenty spent - the next honest query gets a 429. So client errors
// are never retried and the query is not refetched on window focus.

import { useMutation, useQuery, type QueryFunctionContext } from '@tanstack/react-query';
import { api } from './api';
import type {
  BatchTrackResponse,
  CountryListResponse,
  Locale,
  QuoteResponse,
  TrackResponse,
} from './types';

/** 4xx is the caller's to fix; only transport trouble and 5xx are worth another attempt. */
export const wsaQueryDefaults = {
  retry: (failureCount: number, error: unknown) => {
    const status = (error as { status?: number })?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) return false;
    return failureCount < 2;
  },
  staleTime: 60_000,
  refetchOnWindowFocus: false,
} as const;

// ---------------------------------------------------------------- countries

/** ~19 rows, effectively static - cache it hard: it costs the API nothing to serve and it is un-throttled. */
export function useCountryList(lang: Locale = 'zh-CN') {
  return useQuery({
    queryKey: ['wsa', 'countries', lang],
    queryFn: () => api<CountryListResponse>(`/api/v1/countries?lang=${lang}`),
    staleTime: 10 * 60_000,
  });
}

// ---------------------------------------------------------------- tracking

/**
 * `enabled: !!no` is right in spirit, but gate it tighter: WSA-YYYY-NNNN is the only accepted format,
 * and firing at a half-typed input buys you a 422 out of the throttle budget.
 */
export const TRACKING_RE = /^WSA-(\d{4})-(\d{4})$/;

export function useTrackInfo(no: string | undefined, lang: Locale = 'zh-CN') {
  return useQuery({
    queryKey: ['wsa', 'track', no, lang],
    queryFn: () => api<TrackResponse>(`/api/v1/track/${encodeURIComponent(no!)}?lang=${lang}`),
    enabled: Boolean(no && TRACKING_RE.test(no)),
    ...wsaQueryDefaults,
  });
}

/** Batch takes at most 20 numbers; per-item failures come back inside results, not as a rejection. */
export function useBatchTrack(lang: Locale = 'zh-CN') {
  return useMutation({
    // mutationFn receives ONE variable, so lang cannot be a second positional argument.
    mutationFn: ({ numbers }: { numbers: string[] }) =>
      api<BatchTrackResponse>('/api/v1/track', { method: 'POST', body: { numbers, lang } }),
  });
}

// ---------------------------------------------------------------- quoting

export interface QuoteParams {
  width: number;
  height: number;
  grade: 'A' | 'AA' | 'AAA';
  theme: string;
  framing: 'none' | 'wood' | 'metal' | 'museum';
  quantity: number;
  country: string;
  rush?: boolean;
}

export function useQuote(params: QuoteParams | null) {
  return useQuery({
    queryKey: ['wsa', 'quote', params],
    // POST, not GET-with-body: fetch() rejects a body on GET outright. The endpoint accepts both.
    queryFn: ({ signal }: QueryFunctionContext) =>
      api<QuoteResponse>('/api/v1/quote', { method: 'POST', body: params!, signal }),
    // Debounce upstream: this endpoint is what the throttle exists for.
    enabled: Boolean(params),
    staleTime: 30_000,
    ...wsaQueryDefaults,
  });
}
