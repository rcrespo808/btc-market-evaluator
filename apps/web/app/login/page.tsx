import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { DEMO_COOKIE } from '../../lib/supabase/server';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

async function demoLogin(formData: FormData): Promise<void> {
  'use server';
  const next = String(formData.get('next') ?? '/');
  const cookieStore = await cookies();
  cookieStore.set(DEMO_COOKIE, `demo-${randomUUID()}`, {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect(next);
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target = next && next.startsWith('/') ? next : '/';
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  return (
    <main className="shell login-shell">
      <Link href="/" className="wordmark" aria-label="BTC Market Evaluator home">
        <span>⌁</span>BME <small>OBSERVATORY</small>
      </Link>
      <section className="login-card">
        <p className="eyebrow">Account access</p>
        <h1>Sign in</h1>
        <p className="login-copy">
          Trade tracking, notifications, and personal settings require an account. The public dashboard stays
          open without signing in.
        </p>
        {supabaseConfigured && <LoginForm next={target} />}
        {demoMode && (
          <>
            {supabaseConfigured && <div className="login-divider">or</div>}
            <form action={demoLogin} className="login-form">
              <input type="hidden" name="next" value={target} />
              <p className="login-note">
                Demo mode is enabled for this deployment. Continue with a local demo identity — no email
                required, no data leaves this browser session.
              </p>
              <button type="submit" className="btn-secondary">
                Continue with demo account
              </button>
            </form>
          </>
        )}
        {!supabaseConfigured && !demoMode && (
          <p className="login-note">
            Sign-in is not configured for this deployment. Set Supabase environment variables or enable
            DEMO_MODE.
          </p>
        )}
        <Link href="/" className="login-back">
          ← Back to public dashboard
        </Link>
      </section>
    </main>
  );
}
