/**
 * Binance publishes current REST limits in each exchangeInfo response. Consumers
 * should read and enforce those values at runtime rather than rely on these
 * placeholders; no undocumented limits are encoded here.
 */
export const BINANCE_RATE_LIMITS = {
  source: 'exchangeInfo.rateLimits',
  documentation: 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/general-api-information',
} as const;

export const DEFAULT_REST_TIMEOUT_MS = 10_000;
export const DEFAULT_RECONNECT_BASE_DELAY_MS = 500;
export const DEFAULT_RECONNECT_MAX_DELAY_MS = 30_000;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 20_000;
export const LATE_EVENT_THRESHOLD_MS = 5_000;
export const ORDER_BOOK_STALE_THRESHOLD_MS = 5_000;
