'use client';

import { createClient } from './supabase/client';
import { isDemoMode, readDemoUserIdClient } from './demo';

export function apiBase(): string {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Resolves auth headers for a browser-side request: Supabase bearer token, or demo header. */
export async function authHeaders(): Promise<Record<string, string>> {
  const supabase = createClient();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) return { Authorization: `Bearer ${token}` };
  }
  if (isDemoMode()) {
    const demoUserId = readDemoUserIdClient();
    if (demoUserId) return { 'x-demo-user-id': demoUserId };
  }
  return {};
}

export interface ApiEnvelope<T> {
  data: T;
  demo: boolean;
  dataTimestamp: string;
  live: boolean;
  [key: string]: unknown;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiEnvelope<T>> {
  const headers = await authHeaders();
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (response.status === 204) {
    return { data: undefined as T, demo: false, dataTimestamp: new Date().toISOString(), live: true };
  }
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | Record<string, unknown> | null;
  if (!response.ok) {
    const message =
      (json && typeof json === 'object' && 'message' in json && typeof json.message === 'string'
        ? json.message
        : undefined) ?? `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, json);
  }
  return json as ApiEnvelope<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
