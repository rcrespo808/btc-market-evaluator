import type { AggressorSide, MarketType, NormalizedEventEnvelope } from '@bme/shared-types';

export type DecimalString = string;
export type BinanceSymbol = string;

export interface BinanceKline {
  openTime: number;
  closeTime: number;
  symbol: BinanceSymbol;
  interval: string;
  open: DecimalString;
  high: DecimalString;
  low: DecimalString;
  close: DecimalString;
  volume: DecimalString;
  quoteVolume: DecimalString;
  tradeCount: number;
  takerBuyBaseVolume: DecimalString;
  takerBuyQuoteVolume: DecimalString;
}

export interface BinanceDepthSnapshot {
  lastUpdateId: number;
  bids: PriceLevel[];
  asks: PriceLevel[];
}

export interface PriceLevel {
  price: DecimalString;
  quantity: DecimalString;
}

export interface BinanceAggTrade {
  aggregateTradeId: number;
  symbol: BinanceSymbol;
  price: DecimalString;
  quantity: DecimalString;
  firstTradeId: number;
  lastTradeId: number;
  timestamp: number;
  buyerMaker: boolean;
  aggressorSide: AggressorSide;
}

export interface BinanceTicker {
  symbol: BinanceSymbol;
  price: DecimalString;
  eventTime?: number;
}

export interface BinanceServerTime {
  serverTime: number;
}

export interface BinanceExchangeInfo {
  timezone: string;
  serverTime?: number;
  rateLimits: Array<Record<string, unknown>>;
  symbols: Array<Record<string, unknown>>;
}

export interface BinancePremiumIndex {
  symbol: BinanceSymbol;
  markPrice: DecimalString;
  indexPrice: DecimalString;
  estimatedSettlePrice?: DecimalString;
  lastFundingRate: DecimalString;
  nextFundingTime: number;
  time: number;
}

export interface BinanceFundingRate {
  symbol: BinanceSymbol;
  fundingRate: DecimalString;
  fundingTime: number;
  markPrice?: DecimalString;
}

export interface BinanceOpenInterest {
  symbol: BinanceSymbol;
  openInterest: DecimalString;
  time: number;
}

export interface BinanceOpenInterestHistory {
  symbol: BinanceSymbol;
  sumOpenInterest: DecimalString;
  sumOpenInterestValue: DecimalString;
  timestamp: number;
}

export interface BinanceForceOrder {
  symbol: BinanceSymbol;
  side: 'BUY' | 'SELL';
  orderType: string;
  timeInForce: string;
  originalQuantity: DecimalString;
  price: DecimalString;
  averagePrice: DecimalString;
  orderStatus: string;
  lastFilledQuantity: DecimalString;
  accumulatedFilledQuantity: DecimalString;
  tradeTime: number;
}

export interface DepthDiffEvent {
  eventTime: number;
  symbol: BinanceSymbol;
  firstUpdateId: number;
  finalUpdateId: number;
  previousFinalUpdateId?: number;
  bids: PriceLevel[];
  asks: PriceLevel[];
}

export type BinanceEventPayload = Record<string, unknown>;
export type BinanceNormalizedEvent = NormalizedEventEnvelope;

export interface BinanceConnectorOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface WebSocketClientOptions {
  url?: string;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
  heartbeatIntervalMs?: number;
  WebSocket?: typeof import('ws').default;
  now?: () => number;
}

export interface WebSocketSubscription {
  symbol: BinanceSymbol;
  stream: string;
}

export interface ConnectionHealthSnapshot {
  connectionId: string;
  connected: boolean;
  reconnectAttempts: number;
  lastConnectedAt: number | null;
  lastMessageAt: number | null;
  lastPongAt: number | null;
  consecutiveFailures: number;
  latencyMs: number | null;
}

export interface OrderBookFeatureSet {
  bestBid: PriceLevel | null;
  bestAsk: PriceLevel | null;
  spread: DecimalString | null;
  spreadBps: number | null;
  bidDepth: Record<'5' | '10' | '25', DecimalString>;
  askDepth: Record<'5' | '10' | '25', DecimalString>;
  imbalance: number | null;
  nearestBidWall: PriceLevel | null;
  nearestAskWall: PriceLevel | null;
  bookPressure: 'buy' | 'sell' | 'neutral';
  snapshotQuality: 'excellent' | 'good' | 'degraded' | 'stale' | 'empty';
}

export interface EventContext {
  marketType: MarketType;
  connectionId: string;
  receivedTimestamp?: number;
}
