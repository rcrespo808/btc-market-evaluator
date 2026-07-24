export const DEMO_COOKIE = 'bme-demo-user';

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
}

/** Client-safe read of the demo identity cookie (non-httpOnly by design). */
export function readDemoUserIdClient(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${DEMO_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]!) : null;
}
