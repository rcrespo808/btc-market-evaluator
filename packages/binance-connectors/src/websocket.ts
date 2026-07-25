import { loadConfig } from '@bme/config';
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import {
  DEFAULT_HEARTBEAT_INTERVAL_MS, DEFAULT_RECONNECT_BASE_DELAY_MS, DEFAULT_RECONNECT_MAX_DELAY_MS,
} from './constants.js';
import { normalizeBinanceEvent, streamName } from './normalizer.js';
import { ConnectionHealth, createJsonLogger, type StructuredLogger } from './shared.js';
import type { BinanceNormalizedEvent, WebSocketClientOptions } from './types.js';

export abstract class BinanceWebSocketClient extends EventEmitter {
  private socket: WebSocket | null = null;
  private readonly streams = new Set<string>();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private stopped = true;
  private attempts = 0;
  private readonly url: string;
  private readonly WebSocketConstructor: typeof WebSocket;
  private readonly now: () => number;
  private readonly healthTracker: ConnectionHealth;
  private readonly logger: StructuredLogger;

  protected constructor(
    private readonly marketType: 'spot' | 'futures',
    connectionId: string,
    defaultUrl: string,
    options: WebSocketClientOptions = {},
    logger: StructuredLogger = createJsonLogger({ component: 'binance-websocket', connectionId, marketType }),
  ) {
    super();
    this.url = options.url ?? defaultUrl;
    this.WebSocketConstructor = options.WebSocket ?? WebSocket;
    this.now = options.now ?? Date.now;
    this.healthTracker = new ConnectionHealth(connectionId, this.now);
    this.logger = logger;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
    this.reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  }

  private readonly reconnectBaseDelayMs: number;
  private readonly reconnectMaxDelayMs: number;
  private readonly heartbeatIntervalMs: number;

  public subscribe(symbol: string, stream: string): void {
    const name = streamName(symbol, stream);
    this.subscribeRaw(name);
  }
  /** Subscribe using a fully-formed stream name (e.g. `!forceOrder@arr`). */
  public subscribeRaw(name: string): void {
    if (this.streams.has(name)) return;
    this.streams.add(name);
    if (this.socket?.readyState === this.WebSocketConstructor.OPEN) {
      this.socket.send(JSON.stringify({ method: 'SUBSCRIBE', params: [name], id: this.now() }));
    }
  }
  public unsubscribe(symbol: string, stream: string): void {
    const name = streamName(symbol, stream);
    if (!this.streams.delete(name)) return;
    if (this.socket?.readyState === this.WebSocketConstructor.OPEN) this.socket.send(JSON.stringify({ method: 'UNSUBSCRIBE', params: [name], id: this.now() }));
  }
  public start(): void { if (this.stopped) { this.stopped = false; this.connect(); } }
  public health() { return this.healthTracker.snapshot(); }

  public async shutdown(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (!socket || socket.readyState === this.WebSocketConstructor.CLOSED) return;
    await new Promise<void>((resolve) => {
      socket.once('close', () => resolve());
      socket.close(1000, 'graceful shutdown');
    });
  }

  private connect(): void {
    if (this.stopped) return;
    const streams = [...this.streams];
    const endpoint = streams.length === 0 ? `${this.url}/ws` : `${this.url}/stream?streams=${streams.join('/')}`;
    const socket = new this.WebSocketConstructor(endpoint);
    this.socket = socket;
    socket.on('open', () => {
      this.attempts = 0;
      this.healthTracker.connected();
      this.logger.info('connected', { streams: streams.length });
      this.startHeartbeat(socket);
      this.emit('connected', this.health());
    });
    socket.on('message', (data) => {
      this.healthTracker.message();
      try {
        const raw = JSON.parse(data.toString()) as Record<string, unknown>;
        const event = normalizeBinanceEvent(raw, {
          marketType: this.marketType, connectionId: this.health().connectionId, receivedTimestamp: this.now(),
        });
        this.emit('event', event as BinanceNormalizedEvent);
      } catch (error) {
        this.logger.warn('invalid websocket message', { error: error instanceof Error ? error.message : String(error) });
        this.emit('parseError', error);
      }
    });
    socket.on('pong', () => { this.healthTracker.pong(); this.emit('health', this.health()); });
    socket.on('error', (error) => {
      this.healthTracker.failure();
      this.logger.warn('websocket error', { error: error.message });
      this.emit('websocketError', error);
    });
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.healthTracker.disconnected();
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      this.emit('disconnected', this.health());
      this.scheduleReconnect();
    });
  }

  private startHeartbeat(socket: WebSocket): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (socket.readyState !== this.WebSocketConstructor.OPEN) return;
      this.healthTracker.ping();
      socket.ping();
    }, this.heartbeatIntervalMs);
  }
  private scheduleReconnect(): void {
    if (this.stopped) return;
    this.attempts += 1;
    this.healthTracker.reconnecting();
    const exponential = Math.min(this.reconnectMaxDelayMs, this.reconnectBaseDelayMs * 2 ** (this.attempts - 1));
    const delay = Math.round(exponential * (0.8 + Math.random() * 0.4));
    this.logger.info('reconnecting', { attempt: this.attempts, delay });
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}

export class BinanceSpotWebSocketClient extends BinanceWebSocketClient {
  public constructor(connectionId = crypto.randomUUID(), options: WebSocketClientOptions = {}) {
    super('spot', connectionId, options.url ?? loadConfig().BINANCE_SPOT_WS_URL, options);
  }
  public kline(symbol: string, interval: string): void { this.subscribe(symbol, `kline_${interval}`); }
  public aggTrade(symbol: string): void { this.subscribe(symbol, 'aggTrade'); }
  public bookTicker(symbol: string): void { this.subscribe(symbol, 'bookTicker'); }
  public depth(symbol: string): void { this.subscribe(symbol, 'depth@100ms'); }
}

export class BinanceFuturesWebSocketClient extends BinanceWebSocketClient {
  public constructor(connectionId = crypto.randomUUID(), options: WebSocketClientOptions = {}) {
    super('futures', connectionId, options.url ?? loadConfig().BINANCE_FUTURES_WS_URL, options);
  }
  public kline(symbol: string, interval: string): void { this.subscribe(symbol, `kline_${interval}`); }
  public aggTrade(symbol: string): void { this.subscribe(symbol, 'aggTrade'); }
  /**
   * Individual trade stream. Prefer this when `@aggTrade` is unavailable on the
   * local network path (observed: depth/trade/bookTicker work, aggTrade silent).
   */
  public trade(symbol: string): void { this.subscribe(symbol, 'trade'); }
  public markPrice(symbol: string, interval = '1s'): void { this.subscribe(symbol, `markPrice@${interval}`); }
  public bookTicker(symbol: string): void { this.subscribe(symbol, 'bookTicker'); }
  public depth(symbol: string): void { this.subscribe(symbol, 'depth@100ms'); }
  public forceOrder(symbol: string): void { this.subscribe(symbol, 'forceOrder'); }
  /** All-market liquidation stream (may be restricted on some network paths). */
  public allForceOrders(): void { this.subscribeRaw('!forceOrder@arr'); }
}