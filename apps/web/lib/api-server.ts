import { createClient, getDemoUserId } from './supabase/server';
import { isDemoMode } from './demo';
import type { ApiEnvelope } from './api';

export function apiBase(): string {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

/** Resolves auth headers for a server-side request (Server Component / Route Handler). */
export async function authHeadersServer(): Promise<Record<string, string>> {
  const supabase = await createClient();
  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) return { Authorization: `Bearer ${session.access_token}` };
  }
  if (isDemoMode()) {
    const demoUserId = await getDemoUserId();
    if (demoUserId) return { 'x-demo-user-id': demoUserId };
  }
  return {};
}

export async function isAuthenticatedServer(): Promise<boolean> {
  const headers = await authHeadersServer();
  return Object.keys(headers).length > 0;
}

export async function apiFetchServer<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiEnvelope<T> | null> {
  const headers = await authHeadersServer();
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!response.ok) return null;
    return (await response.json()) as ApiEnvelope<T>;
  } catch {
    return null;
  }
}
