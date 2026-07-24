import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '@bme/config';

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type Pagination = z.infer<typeof paginationSchema>;

export const candleQuerySchema = paginationSchema.extend({
  interval: z.enum(['1m', '5m', '15m', '1h', '4h', '1d']).default('1m'),
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  marketType: z.enum(['spot', 'futures']).default('spot'),
  start: z.coerce.date().optional(),
  end: z.coerce.date().optional(),
});

export const marketQuerySchema = paginationSchema.extend({
  symbol: z.literal('BTCUSDT').default('BTCUSDT'),
  marketType: z.enum(['spot', 'futures']).optional(),
  start: z.coerce.date().optional(),
  end: z.coerce.date().optional(),
});

export const flowQuerySchema = marketQuerySchema.extend({
  interval: z.enum(['1s', '10s', '1m', '5m']).default('1m'),
});

export const liquidationQuerySchema = marketQuerySchema.extend({
  interval: z.enum(['1s', '10s', '1m', '5m', '15m']).default('1m'),
});

export const idSchema = z.object({ id: z.string().min(1).max(128) });
export const uuidIdSchema = z.object({ id: z.string().uuid('id must be a UUID.') });

export interface EnvelopeExtra {
  [key: string]: unknown;
}

/** Standard success envelope: { data, demo, dataTimestamp, live }. */
export function envelope<T>(config: AppConfig, data: T, extra: EnvelopeExtra = {}) {
  return {
    data,
    demo: config.DEMO_MODE,
    dataTimestamp: new Date().toISOString(),
    live: !config.DEMO_MODE,
    ...extra,
  };
}

export function parse<T extends z.ZodTypeAny>(
  schema: T,
  value: unknown,
  reply: FastifyReply,
): z.output<T> | undefined {
  const result = schema.safeParse(value);
  if (!result.success) {
    void reply.code(400).send({
      error: 'VALIDATION_ERROR',
      message: 'Invalid request parameters.',
      details: result.error.flatten(),
    });
    return undefined;
  }
  return result.data;
}

export function validationError(reply: FastifyReply, message: string, details: unknown) {
  return reply.code(400).send({ error: 'VALIDATION_ERROR', message, details });
}

export function notFound(reply: FastifyReply, message: string) {
  return reply.code(404).send({ error: 'NOT_FOUND', message });
}

export function unauthorized(reply: FastifyReply, message = 'Authentication required.') {
  return reply.code(401).send({ error: 'UNAUTHORIZED', message });
}

export function paged<T>(items: T[], limit: number, offset: number, total = items.length) {
  return { items: items.slice(offset, offset + limit), limit, offset, total };
}

export function serialize<T>(value: T): T {
  if (value instanceof Date) return value.toISOString() as unknown as T;
  if (Array.isArray(value)) return value.map(serialize) as unknown as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, serialize(item)]),
    ) as T;
  }
  return value;
}
