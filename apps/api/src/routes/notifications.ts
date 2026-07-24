import { and, count, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { notificationPreferences, pushSubscriptions, tradeNotifications } from '@bme/database';
import { requireAuth } from '../auth.js';
import type { AppContext } from '../lib/context.js';
import { envelope, notFound, paginationSchema, parse, serialize, uuidIdSchema, validationError } from '../lib/http.js';

const notificationQuerySchema = paginationSchema.extend({
  unreadOnly: z.coerce.boolean().default(false),
});

const preferencesPatchSchema = z.object({
  globalEnabled: z.boolean().optional(),
  quietHoursStart: z.number().int().min(0).max(23).nullable().optional(),
  quietHoursEnd: z.number().int().min(0).max(23).nullable().optional(),
  quietHoursTz: z.string().nullable().optional(),
  perType: z.record(z.unknown()).optional(),
  webPushEnabled: z.boolean().optional(),
  minScoreChange: z.number().int().min(0).max(100).optional(),
});

const defaultPreferences = {
  globalEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
  quietHoursTz: null,
  perType: {},
  webPushEnabled: false,
  minScoreChange: 5,
};

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  userAgent: z.string().optional(),
});

export function notificationsRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', requireAuth);

    app.get('/notifications', async (request, reply) => {
      const user = request.user!;
      const query = parse(notificationQuerySchema, request.query, reply);
      if (!query) return;
      const conditions = [eq(tradeNotifications.userId, user.id)];
      if (query.unreadOnly) conditions.push(isNull(tradeNotifications.readAt));
      const rows = await ctx.db
        .select()
        .from(tradeNotifications)
        .where(and(...conditions))
        .orderBy(desc(tradeNotifications.createdAt))
        .limit(query.limit)
        .offset(query.offset);
      const [totalRow] = await ctx.db
        .select({ total: count() })
        .from(tradeNotifications)
        .where(and(...conditions));
      return envelope(ctx.config, {
        items: serialize(rows),
        limit: query.limit,
        offset: query.offset,
        total: Number(totalRow?.total ?? 0),
      });
    });

    app.get('/notifications/unread-count', async (request) => {
      const user = request.user!;
      const [totalRow] = await ctx.db
        .select({ total: count() })
        .from(tradeNotifications)
        .where(and(eq(tradeNotifications.userId, user.id), isNull(tradeNotifications.readAt)));
      return envelope(ctx.config, { count: Number(totalRow?.total ?? 0) });
    });

    app.patch('/notifications/:id/read', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const [updated] = await ctx.db
        .update(tradeNotifications)
        .set({ readAt: new Date() })
        .where(and(eq(tradeNotifications.id, params.id), eq(tradeNotifications.userId, user.id)))
        .returning();
      if (!updated) return notFound(reply, 'Notification not found.');
      return envelope(ctx.config, serialize(updated));
    });

    app.patch('/notifications/read-all', async (request) => {
      const user = request.user!;
      const updated = await ctx.db
        .update(tradeNotifications)
        .set({ readAt: new Date() })
        .where(and(eq(tradeNotifications.userId, user.id), isNull(tradeNotifications.readAt)))
        .returning({ id: tradeNotifications.id });
      return envelope(ctx.config, { updated: updated.length });
    });

    app.get('/notification-preferences', async (request) => {
      const user = request.user!;
      const [row] = await ctx.db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, user.id))
        .limit(1);
      return envelope(ctx.config, row ? serialize(row) : { userId: user.id, ...defaultPreferences });
    });

    app.patch('/notification-preferences', async (request, reply) => {
      const user = request.user!;
      const body = parse(preferencesPatchSchema, request.body, reply);
      if (!body) return;
      const [existing] = await ctx.db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, user.id))
        .limit(1);

      if (!existing) {
        const [created] = await ctx.db
          .insert(notificationPreferences)
          .values({ userId: user.id, ...defaultPreferences, ...body })
          .returning();
        return envelope(ctx.config, serialize(created));
      }
      const [updated] = await ctx.db
        .update(notificationPreferences)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(notificationPreferences.userId, user.id))
        .returning();
      return envelope(ctx.config, serialize(updated));
    });

    app.post('/push-subscriptions', async (request, reply) => {
      const user = request.user!;
      const body = parse(pushSubscriptionSchema, request.body, reply);
      if (!body) return;
      const [created] = await ctx.db
        .insert(pushSubscriptions)
        .values({
          userId: user.id,
          endpoint: body.endpoint,
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
          userAgent: body.userAgent ?? null,
          lastUsedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: { p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent: body.userAgent ?? null, lastUsedAt: new Date() },
        })
        .returning();
      if (!created) return validationError(reply, 'Failed to persist push subscription.', {});
      return reply.code(201).send(envelope(ctx.config, serialize(created)));
    });

    app.delete('/push-subscriptions/:id', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const deleted = await ctx.db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.id, params.id), eq(pushSubscriptions.userId, user.id)))
        .returning({ id: pushSubscriptions.id });
      if (deleted.length === 0) return notFound(reply, 'Push subscription not found.');
      return reply.code(204).send();
    });
  };
}
