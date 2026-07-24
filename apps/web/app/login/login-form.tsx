'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@bme/ui';
import { createClient } from '../../lib/supabase/client';

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'password' | 'magic-link'>('password');
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'error' | 'sent'; message?: string }>({
    kind: 'idle',
  });

  const supabase = createClient();

  if (!supabase) {
    return (
      <p className="login-note">
        Supabase is not configured for this deployment. Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable account sign-in.
      </p>
    );
  }

  const handlePasswordSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus({ kind: 'busy' });
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setStatus({ kind: 'error', message: error.message });
      return;
    }
    router.push(next);
    router.refresh();
  };

  const handleMagicLink = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus({ kind: 'busy' });
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`
        : undefined;
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    if (error) {
      setStatus({ kind: 'error', message: error.message });
      return;
    }
    setStatus({ kind: 'sent', message: 'Check your inbox for a sign-in link.' });
  };

  return (
    <form className="login-form" onSubmit={mode === 'password' ? handlePasswordSignIn : handleMagicLink}>
      <div className="login-tabs" role="group" aria-label="Sign-in method">
        <button type="button" className={mode === 'password' ? 'active' : ''} onClick={() => setMode('password')}>
          Email + password
        </button>
        <button type="button" className={mode === 'magic-link' ? 'active' : ''} onClick={() => setMode('magic-link')}>
          Magic link
        </button>
      </div>
      <label>
        Email
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
        />
      </label>
      {mode === 'password' && (
        <label>
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
        </label>
      )}
      <button type="submit" className="btn-primary" disabled={status.kind === 'busy'}>
        {status.kind === 'busy' ? 'Signing in…' : mode === 'password' ? 'Sign in' : 'Send magic link'}
      </button>
      {status.kind === 'error' && <Badge tone="negative">{status.message}</Badge>}
      {status.kind === 'sent' && <Badge tone="positive">{status.message}</Badge>}
    </form>
  );
}
