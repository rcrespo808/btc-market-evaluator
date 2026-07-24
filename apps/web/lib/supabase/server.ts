import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { DEMO_COOKIE } from '../demo';
import { supabaseConfigured } from './client';

/**
 * Server-side Supabase client bound to the current request's cookies.
 * Returns null when Supabase env vars are not configured (demo-only deployments).
 */
export async function createClient() {
  if (!supabaseConfigured()) return null;
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component; middleware refreshes the session instead.
          }
        },
      },
    },
  );
}

export async function getDemoUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(DEMO_COOKIE)?.value ?? null;
}

export { DEMO_COOKIE };
