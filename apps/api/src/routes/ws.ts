import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { RealtimeMessage } from '@bme/shared-types';
import type { Authenticator, AuthUser } from '../auth.js';
import type { AppContext } from '../lib/context.js';
import { buildSnapshot } from '../realtime/snapshot.js';
import type { RealtimeHub } from '../realtime/hub.js';

const HEARTBEAT_INTERVAL_MS = 15_000;
const MAX_BUFFERED_BYTES = 1_000_000;
const MAX_CONSECUTIVE_DROPS = 3;

function newMessage<T extends RealtimeMessage['type']>(
  type: T,
  payload: Extract<RealtimeMessage, { type: T }>['payload'],
): RealtimeMessage {
  return { type, id: randomUUID(), timestamp: new Date().toISOString(), payload } as RealtimeMessage;
}

export function wsRoutes(ctx: AppContext, hub: RealtimeHub, authenticator: Authenticator): FastifyPluginAsync {
  return async (app) => {
    app.get('/ws', { websocket: true }, (socket, request) => {
      const query = request.query as Record<string, string | undefined>;
      let user: AuthUser | null = null;
      let consecutiveDrops = 0;

      const send = (message: RealtimeMessage): void => {
        if (socket.readyState !== socket.OPEN) return;
        if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
          consecutiveDrops += 1;
          request.log.warn({ bufferedAmount: socket.bufferedAmount }, 'dropping realtime message for slow client');
          if (consecutiveDrops >= MAX_CONSECUTIVE_DROPS) {
            request.log.warn('terminating unresponsive websocket client');
            socket.terminate();
          }
          return;
        }
        consecutiveDrops = 0;
        socket.send(JSON.stringify(message));
      };

      const sendSnapshot = async (): Promise<void> => {
        try {
          const payload = await buildSnapshot(ctx);
          send(newMessage('snapshot', payload));
        } catch (error) {
          request.log.error({ err: error }, 'failed to build realtime snapshot');
        }
      };

      const resolveAuth = async (): Promise<void> => {
        if (typeof query.token === 'string' && query.token.length > 0) {
          user = await authenticator.verifyToken(query.token);
        } else if (ctx.config.DEMO_MODE && typeof query.demoUserId === 'string') {
          user = authenticator.demoUser(query.demoUserId);
        }
      };

      const unsubscribe = hub.subscribe((event) => {
        if (event.userId && event.userId !== user?.id) return;
        send(event.message);
      });

      const heartbeat = setInterval(() => {
        send(newMessage('heartbeat', { serverTime: new Date().toISOString() }));
      }, HEARTBEAT_INTERVAL_MS);

      socket.on('message', (raw: Buffer) => {
        void (async () => {
          let parsed: { type?: string; token?: string } | null = null;
          try {
            parsed = JSON.parse(raw.toString());
          } catch {
            return;
          }
          if (!parsed || typeof parsed.type !== 'string') return;
          if (parsed.type === 'auth' && typeof parsed.token === 'string') {
            user = await authenticator.verifyToken(parsed.token);
            send(newMessage('heartbeat', { serverTime: new Date().toISOString() }));
          } else if (parsed.type === 'resync') {
            await sendSnapshot();
          }
        })();
      });

      socket.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });

      socket.on('error', (error) => {
        request.log.warn({ err: error }, 'websocket client error');
      });

      void resolveAuth().then(sendSnapshot);
    });
  };
}
