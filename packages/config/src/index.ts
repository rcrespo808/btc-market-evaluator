import { z } from 'zod';

const boolFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((v) => {
    if (typeof v === 'boolean') return v;
    return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
  });

export const EnvSchema = z
  .object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DEMO_MODE: boolFromEnv.default(false),

  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),

  BINANCE_SPOT_REST_URL: z.string().url().default('https://api.binance.com'),
  BINANCE_SPOT_WS_URL: z.string().url().default('wss://stream.binance.com:9443'),
  BINANCE_FUTURES_REST_URL: z.string().url().default('https://fapi.binance.com'),
  BINANCE_FUTURES_WS_URL: z.string().url().default('wss://fstream.binance.com'),

  API_PORT: z.coerce.number().int().positive().default(3001),
  COLLECTOR_PORT: z.coerce.number().int().positive().default(3002),

  ORDER_BOOK_SNAPSHOT_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  OPEN_INTEREST_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
  EVALUATION_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),

  RAW_TRADE_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
  ORDER_BOOK_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  ENABLE_RAW_TRADE_STORAGE: boolFromEnv.default(true),
  ENABLE_ORDER_BOOK_COLLECTION: boolFromEnv.default(true),

  NEXT_PUBLIC_API_URL: z.string().optional(),
  NEXT_PUBLIC_WS_URL: z.string().optional(),
  NEXT_PUBLIC_DEMO_MODE: boolFromEnv.optional(),
})
  .superRefine((data, ctx) => {
    if (!data.DEMO_MODE && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'Required when DEMO_MODE is false',
      });
    }
  });

export type AppConfig = z.infer<typeof EnvSchema> & { DATABASE_URL: string };

let cached: AppConfig | null = null;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid configuration. Missing or invalid environment variables:\n${details}`);
  }
  cached = {
    ...parsed.data,
    DATABASE_URL:
      parsed.data.DATABASE_URL ??
      'postgresql://bme:bme@localhost:5432/btc_market_evaluator',
  };
  return cached;
}

export function resetConfigCache(): void {
  cached = null;
}

/** Thresholds stored in versioned engine configuration — not scattered magic numbers. */
export const EngineThresholds = {
  version: '0.1.0',
  minRewardRisk: 1.5,
  maxLeverage: 5 as const,
  largeTradePercentile: 95,
  orderBookSnapshotIntervalMs: 2000,
  temperatureRiskMultipliers: {
    cold: 0.85,
    quiet: 0.9,
    normal: 1.0,
    warm: 1.2,
    hot: 1.45,
    extreme: 2.0,
  },
  confidenceBands: {
    very_low: [0, 25] as const,
    low: [25, 45] as const,
    moderate: [45, 70] as const,
    high: [70, 100] as const,
  },
  dataQualityBands: {
    unusable: [0, 30] as const,
    poor: [30, 50] as const,
    degraded: [50, 70] as const,
    good: [70, 85] as const,
    excellent: [85, 100] as const,
  },
  proposalTtlMs: 4 * 60 * 60 * 1000,
  eventEvalThrottleMs: 30_000,
  maxCandlePoints: 5000,
  defaultHistoryPageSize: 50,
  maxHistoryPageSize: 200,
} as const;
