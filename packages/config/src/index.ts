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
  /** Comma-separated list of allowed browser origins for the API's CORS policy in production. */
  CORS_ALLOWED_ORIGINS: z.string().optional(),

  ORDER_BOOK_SNAPSHOT_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  OPEN_INTEREST_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
  EVALUATION_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),

  RAW_TRADE_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
  ORDER_BOOK_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  ENABLE_RAW_TRADE_STORAGE: boolFromEnv.default(true),
  ENABLE_ORDER_BOOK_COLLECTION: boolFromEnv.default(true),

  LARGE_TRADE_NOTIONAL_USD: z.coerce.number().positive().default(100_000),
  LARGE_TRADE_PERCENTILE: z.coerce.number().min(50).max(99.9).default(95),

  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().optional(),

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
  // Render (and most PaaS providers) inject PORT for web services and route traffic
  // to it; prefer it over API_PORT whenever API_PORT hasn't been explicitly configured,
  // so the app always binds to the port the platform actually expects.
  const effectiveEnv =
    env.PORT && !env.API_PORT ? { ...env, API_PORT: env.PORT } : env;
  const parsed = EnvSchema.safeParse(effectiveEnv);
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
  version: '0.2.0',
  minRewardRisk: 1.5,
  maxLeverage: 5 as const,
  maxAnalyzableLeverage: 125 as const,
  largeTradePercentile: 95,
  largeTradeNotionalUsd: 100_000,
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
  eventEvalThrottleMs: 5_000,
  tradeEvalDebounceMs: 2_000,
  minNotificationScoreChange: 5,
  notificationCooldownsMs: {
    trade_strengthened: 120_000,
    trade_weakened: 120_000,
    trade_at_risk: 60_000,
    trade_invalidated: 0,
    liquidation_risk: 30_000,
    data_quality_warning: 300_000,
  },
  maxDataAgeMs: {
    trades: 15_000,
    orderBook: 10_000,
    candles: 120_000,
    openInterest: 180_000,
    funding: 8 * 60 * 60 * 1000,
    markPrice: 15_000,
  },
  flowBucketIntervalsMs: {
    '1s': 1_000,
    '10s': 10_000,
    '1m': 60_000,
    '5m': 300_000,
  },
  liquidationBucketIntervalsMs: {
    '1s': 1_000,
    '10s': 10_000,
    '1m': 60_000,
    '5m': 300_000,
    '15m': 900_000,
  },
  maxCandlePoints: 5000,
  defaultHistoryPageSize: 50,
  maxHistoryPageSize: 200,
} as const;
