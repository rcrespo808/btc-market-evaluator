import { createSecretKey } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify } from 'jose';
import { unauthorized } from './lib/http.js';
import type { AppContext } from './lib/context.js';

export interface AuthUser {
  id: string;
  email?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}

export interface Authenticator {
  /** Verifies a Supabase-issued HS256 JWT. Returns null if absent, malformed, or expired. */
  verifyToken(token: string | undefined | null): Promise<AuthUser | null>;
  /** DEMO_MODE-only escape hatch for e2e tests: trust an `x-demo-user-id` header/value verbatim. */
  demoUser(id: string | undefined | null): AuthUser | null;
  /**
   * Attaches the `request.user` decorator + onRequest hook directly onto `app`.
   * Intentionally NOT a `register()`-ed plugin: Fastify's encapsulation would scope
   * the hook to a child context and it would never run for sibling route plugins.
   */
  attach(app: FastifyInstance): void;
}

function extractBearerToken(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

export function createAuthenticator(ctx: AppContext): Authenticator {
  const secretValue = ctx.config.SUPABASE_JWT_SECRET;
  const secretKey = secretValue ? createSecretKey(Buffer.from(secretValue, 'utf8')) : null;

  async function verifyToken(token: string | undefined | null): Promise<AuthUser | null> {
    if (!token || !secretKey) return null;
    try {
      const { payload } = await jwtVerify(token, secretKey, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
      const email =
        typeof payload.email === 'string'
          ? payload.email
          : typeof (payload as { user_metadata?: { email?: unknown } }).user_metadata?.email ===
              'string'
            ? (payload as { user_metadata?: { email?: string } }).user_metadata?.email
            : undefined;
      return { id: payload.sub, email };
    } catch {
      return null;
    }
  }

  function demoUser(id: string | undefined | null): AuthUser | null {
    if (!ctx.config.DEMO_MODE) return null;
    if (typeof id !== 'string' || id.length === 0) return null;
    return { id };
  }

  function attach(app: FastifyInstance): void {
    app.decorateRequest('user', null);

    app.addHook('onRequest', async (request: FastifyRequest) => {
      request.user = null;

      const demo = demoUser(
        typeof request.headers['x-demo-user-id'] === 'string'
          ? (request.headers['x-demo-user-id'] as string)
          : null,
      );
      if (demo) {
        request.user = demo;
        return;
      }

      const token = extractBearerToken(request.headers.authorization);
      if (token) {
        request.user = await verifyToken(token);
      }
    });
  }

  return { verifyToken, demoUser, attach };
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    await unauthorized(reply);
  }
}
