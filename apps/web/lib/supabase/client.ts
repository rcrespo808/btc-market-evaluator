'use client';

import { createBrowserClient } from '@supabase/ssr';

export function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

/** Returns null when Supabase env vars are not configured (e.g. demo-only deployments). */
export function createClient(): ReturnType<typeof createBrowserClient> | null {
  if (!supabaseConfigured()) return null;
  if (!browserClient) {
    browserClient = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return browserClient;
}
