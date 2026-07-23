import { LATE_EVENT_THRESHOLD_MS } from './constants.js';
import type { ConnectionHealthSnapshot } from './types.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface StructuredLogger {
  log(level: LogLevel, message: string, fields?: Record<string, unknown>): void;
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export function createJsonLogger(
  bindings: Record<string, unknown> = {},
  write: (line: string) => void = (line) => console.log(line),
): StructuredLogger {
  const log = (level: LogLevel, message: string, fields: Record<string, unknown> = {}) =>
    write(JSON.stringify({ timestamp: new Date().toISOString(), level, message, ...bindings, ...fields }));
  return {
    log,
    debug: (message, fields) => log('debug', message, fields),
    info: (message, fields) => log('info', message, fields),
    warn: (message, fields) => log('warn', message, fields),
    error: (message, fields) => log('error', message, fields),
  };
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;

  public constructor(
    private readonly failureThreshold = 5,
    private readonly resetTimeoutMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  public get state(): 'closed' | 'open' | 'half-open' {
    if (this.openedAt === null) return 'closed';
    return this.now() - this.openedAt >= this.resetTimeoutMs ? 'half-open' : 'open';
  }

  public async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.state === 'open') throw new Error('Circuit breaker is open');
    try {
      const value = await operation();
      this.recordSuccess();
      return value;
    } catch (error) {
      this.recordFailure();
      throw error;
    }
  }

  public recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
  }

  public recordFailure(): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) this.openedAt = this.now();
  }
}

export class ConnectionHealth {
  private readonly value: ConnectionHealthSnapshot;
  private pingSentAt: number | null = null;

  public constructor(connectionId: string, private readonly now: () => number = Date.now) {
    this.value = {
      connectionId,
      connected: false,
      reconnectAttempts: 0,
      lastConnectedAt: null,
      lastMessageAt: null,
      lastPongAt: null,
      consecutiveFailures: 0,
      latencyMs: null,
    };
  }

  public connected(): void {
    this.value.connected = true;
    this.value.lastConnectedAt = this.now();
    this.value.consecutiveFailures = 0;
  }
  public disconnected(): void { this.value.connected = false; }
  public reconnecting(): void { this.value.reconnectAttempts += 1; }
  public failure(): void { this.value.consecutiveFailures += 1; }
  public message(): void { this.value.lastMessageAt = this.now(); }
  public ping(): void { this.pingSentAt = this.now(); }
  public pong(): void {
    const at = this.now();
    this.value.lastPongAt = at;
    this.value.latencyMs = this.pingSentAt === null ? null : at - this.pingSentAt;
    this.pingSentAt = null;
  }
  public snapshot(): ConnectionHealthSnapshot { return { ...this.value }; }
}

export class DuplicateDetector {
  private readonly seen = new Map<string, number>();

  public constructor(private readonly maxEntries = 50_000) {}

  public isDuplicate(eventId: string): boolean {
    if (this.seen.has(eventId)) return true;
    this.seen.set(eventId, Date.now());
    if (this.seen.size > this.maxEntries) this.seen.delete(this.seen.keys().next().value as string);
    return false;
  }
  public clear(): void { this.seen.clear(); }
}

export function isLateEvent(exchangeTimestamp: number, receivedTimestamp = Date.now()): boolean {
  return receivedTimestamp - exchangeTimestamp > LATE_EVENT_THRESHOLD_MS;
}

export class ClockDriftMonitor {
  private readonly samples: number[] = [];
  public constructor(private readonly maxSamples = 10, private readonly now: () => number = Date.now) {}
  public recordServerTime(serverTime: number, requestStartedAt: number, responseReceivedAt = this.now()): number {
    const estimatedServerNow = serverTime + (responseReceivedAt - requestStartedAt) / 2;
    const drift = estimatedServerNow - responseReceivedAt;
    this.samples.push(drift);
    if (this.samples.length > this.maxSamples) this.samples.shift();
    return drift;
  }
  public get driftMs(): number | null {
    if (this.samples.length === 0) return null;
    return this.samples.reduce((sum, value) => sum + value, 0) / this.samples.length;
  }
}
