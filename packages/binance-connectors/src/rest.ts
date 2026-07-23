import { loadConfig } from '@bme/config';
import { z } from 'zod';
import { DEFAULT_REST_TIMEOUT_MS } from './constants.js';
import type {
  BinanceAggTrade, BinanceConnectorOptions, BinanceDepthSnapshot, BinanceExchangeInfo, BinanceForceOrder,
  BinanceFundingRate, BinanceKline, BinanceOpenInterest, BinanceOpenInterestHistory, BinancePremiumIndex,
  BinanceServerTime, BinanceTicker, PriceLevel,
} from './types.js';

const priceLevels = (levels: unknown): PriceLevel[] =>
  z.array(z.tuple([z.string(), z.string()])).parse(levels).map(([price, quantity]) => ({ price, quantity }));

function aggressorSide(buyerMaker: boolean): 'buy' | 'sell' {
  return buyerMaker ? 'sell' : 'buy';
}

abstract class BinanceRestClient {
  protected readonly fetcher: typeof fetch;
  protected readonly timeoutMs: number;

  protected constructor(protected readonly baseUrl: string, options: BinanceConnectorOptions = {}) {
    this.fetcher = options.fetch ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REST_TIMEOUT_MS;
  }

  protected async get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Binance REST ${response.status}: ${await response.text()}`);
      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  public async exchangeInfo(symbol?: string): Promise<BinanceExchangeInfo> {
    return this.get<BinanceExchangeInfo>('/api/v3/exchangeInfo', { symbol });
  }
  public async depth(symbol: string, limit?: number): Promise<BinanceDepthSnapshot> {
    const raw = await this.get<{ lastUpdateId: number; bids: unknown; asks: unknown }>('/api/v3/depth', { symbol, limit });
    return { lastUpdateId: raw.lastUpdateId, bids: priceLevels(raw.bids), asks: priceLevels(raw.asks) };
  }
  public async ticker(symbol: string): Promise<BinanceTicker> {
    const raw = await this.get<{ symbol: string; price: string }>('/api/v3/ticker/price', { symbol });
    return raw;
  }
  public async serverTime(): Promise<BinanceServerTime> { return this.get<BinanceServerTime>('/api/v3/time'); }
  public async aggTrades(symbol: string, options: { fromId?: number; startTime?: number; endTime?: number; limit?: number } = {}): Promise<BinanceAggTrade[]> {
    const raw = await this.get<Array<{ a: number; s: string; p: string; q: string; f: number; l: number; T: number; m: boolean }>>('/api/v3/aggTrades', { symbol, ...options });
    return raw.map((trade) => ({
      aggregateTradeId: trade.a, symbol: trade.s, price: trade.p, quantity: trade.q, firstTradeId: trade.f,
      lastTradeId: trade.l, timestamp: trade.T, buyerMaker: trade.m, aggressorSide: aggressorSide(trade.m),
    }));
  }
  protected parseKlines(raw: unknown): BinanceKline[] {
    return z.array(z.array(z.union([z.string(), z.number()]))).parse(raw).map((row) => ({
      openTime: Number(row[0]), open: String(row[1]), high: String(row[2]), low: String(row[3]), close: String(row[4]),
      volume: String(row[5]), closeTime: Number(row[6]), quoteVolume: String(row[7]), tradeCount: Number(row[8]),
      takerBuyBaseVolume: String(row[9]), takerBuyQuoteVolume: String(row[10]), symbol: '', interval: '',
    }));
  }
}

export class BinanceSpotRestClient extends BinanceRestClient {
  public constructor(options: BinanceConnectorOptions = {}) {
    super(options.baseUrl ?? loadConfig().BINANCE_SPOT_REST_URL, options);
  }
  public async klines(symbol: string, interval: string, options: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<BinanceKline[]> {
    const rows = this.parseKlines(await this.get<unknown>('/api/v3/klines', { symbol, interval, ...options }));
    return rows.map((row) => ({ ...row, symbol, interval }));
  }
}

export class BinanceFuturesRestClient extends BinanceRestClient {
  public constructor(options: BinanceConnectorOptions = {}) {
    super(options.baseUrl ?? loadConfig().BINANCE_FUTURES_REST_URL, options);
  }
  public override async exchangeInfo(symbol?: string): Promise<BinanceExchangeInfo> {
    return this.get<BinanceExchangeInfo>('/fapi/v1/exchangeInfo', { symbol });
  }
  public override async depth(symbol: string, limit?: number): Promise<BinanceDepthSnapshot> {
    const raw = await this.get<{ lastUpdateId: number; bids: unknown; asks: unknown }>('/fapi/v1/depth', { symbol, limit });
    return { lastUpdateId: raw.lastUpdateId, bids: priceLevels(raw.bids), asks: priceLevels(raw.asks) };
  }
  public override async serverTime(): Promise<BinanceServerTime> { return this.get<BinanceServerTime>('/fapi/v1/time'); }
  public async klines(symbol: string, interval: string, options: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<BinanceKline[]> {
    const rows = this.parseKlines(await this.get<unknown>('/fapi/v1/klines', { symbol, interval, ...options }));
    return rows.map((row) => ({ ...row, symbol, interval }));
  }
  public async premiumIndex(symbol?: string): Promise<BinancePremiumIndex | BinancePremiumIndex[]> {
    return this.get<BinancePremiumIndex | BinancePremiumIndex[]>('/fapi/v1/premiumIndex', { symbol });
  }
  public async fundingRate(symbol: string, options: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<BinanceFundingRate[]> {
    return this.get<BinanceFundingRate[]>('/fapi/v1/fundingRate', { symbol, ...options });
  }
  public async openInterest(symbol: string): Promise<BinanceOpenInterest> {
    return this.get<BinanceOpenInterest>('/fapi/v1/openInterest', { symbol });
  }
  public async openInterestHist(symbol: string, period: string, options: { limit?: number; startTime?: number; endTime?: number } = {}): Promise<BinanceOpenInterestHistory[]> {
    return this.get<BinanceOpenInterestHistory[]>('/futures/data/openInterestHist', { symbol, period, ...options });
  }
  public async forceOrders(options: { symbol?: string; autoCloseType?: string; startTime?: number; endTime?: number; limit?: number } = {}): Promise<BinanceForceOrder[]> {
    return this.get<BinanceForceOrder[]>('/fapi/v1/allForceOrders', options);
  }
}
