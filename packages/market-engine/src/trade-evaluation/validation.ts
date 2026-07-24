import type {
  TradeDirection,
  TradeEntryType,
  TradeIntentStatus,
  TradeMarketType,
  TradeTimeframe,
} from '@bme/shared-types';
import { decimal } from '../decimal.js';

/** Create payload for a user-submitted trade intent (ids assigned by persistence). */
export interface TradeIntentCreate {
  instrument: string;
  marketType: TradeMarketType;
  direction: TradeDirection;
  status: TradeIntentStatus;
  entryType: TradeEntryType;
  entryPrice?: string;
  entryMin?: string;
  entryMax?: string;
  stopPrice: string;
  targets: string[];
  timeframe: TradeTimeframe;
  leverage?: number;
  positionNotional?: string;
  collateral?: string;
  liquidationPrice?: string;
  marginMode?: 'isolated' | 'cross';
  actualEntryPrice?: string;
  openedAt?: string;
  thesis?: string;
  expiresAt?: string;
  lifecycleState?: string;
}

export type ValidationResult =
  | { ok: true; value: TradeIntentCreate }
  | { ok: false; errors: string[] };

const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const DIRECTIONS = new Set(['long', 'short']);
const STATUSES = new Set(['idea', 'planned', 'entered']);
const MARKET_TYPES = new Set(['spot', 'perpetual']);
const ENTRY_TYPES = new Set(['market', 'limit', 'zone']);
const TIMEFRAMES = new Set(['scalp', 'intraday', 'swing']);

function isDecimal(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL_RE.test(value);
}

/** Resolve the reference entry used for stop/target direction checks. */
export function resolveEntryReference(intent: TradeIntentCreate): string | null {
  if (intent.status === 'entered' && isDecimal(intent.actualEntryPrice)) {
    return intent.actualEntryPrice;
  }
  if (isDecimal(intent.entryPrice)) return intent.entryPrice;
  if (isDecimal(intent.entryMin) && isDecimal(intent.entryMax)) {
    const sum = decimal.add(intent.entryMin, intent.entryMax);
    return decimal.div(sum, '2');
  }
  if (isDecimal(intent.entryMin)) return intent.entryMin;
  if (isDecimal(intent.entryMax)) return intent.entryMax;
  return null;
}

export function validateTradeIntent(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Trade intent must be an object.'] };
  }

  const raw = input as Record<string, unknown>;

  if (raw.instrument !== 'BTCUSDT') {
    errors.push('instrument must be BTCUSDT (Bitcoin-only evaluator).');
  }

  if (!DIRECTIONS.has(String(raw.direction))) {
    errors.push('direction must be "long" or "short".');
  }

  if (!STATUSES.has(String(raw.status))) {
    errors.push('status must be "idea", "planned", or "entered".');
  }

  if (!MARKET_TYPES.has(String(raw.marketType))) {
    errors.push('marketType must be "spot" or "perpetual".');
  }

  if (!ENTRY_TYPES.has(String(raw.entryType))) {
    errors.push('entryType must be "market", "limit", or "zone".');
  }

  if (!TIMEFRAMES.has(String(raw.timeframe))) {
    errors.push('timeframe must be "scalp", "intraday", or "swing".');
  }

  if (!isDecimal(raw.stopPrice)) {
    errors.push('stopPrice is required and must be a decimal string.');
  }

  if (!Array.isArray(raw.targets)) {
    errors.push('targets must be an array of 1–3 decimal price strings.');
  } else {
    if (raw.targets.length < 1 || raw.targets.length > 3) {
      errors.push('Provide 1–3 targets (got ' + raw.targets.length + ').');
    }
    for (let i = 0; i < raw.targets.length; i += 1) {
      if (!isDecimal(raw.targets[i])) {
        errors.push(`targets[${i}] must be a decimal string.`);
      }
    }
  }

  for (const field of ['entryPrice', 'entryMin', 'entryMax', 'actualEntryPrice', 'liquidationPrice'] as const) {
    const value = raw[field];
    if (value !== undefined && value !== null && !isDecimal(value)) {
      errors.push(`${field} must be a decimal string when provided.`);
    }
  }

  if (raw.leverage !== undefined && raw.leverage !== null) {
    if (typeof raw.leverage !== 'number' || !Number.isFinite(raw.leverage)) {
      errors.push('leverage must be a finite number between 1 and 125.');
    } else if (raw.leverage < 1 || raw.leverage > 125) {
      errors.push('leverage must be between 1 and 125 (analyzed only; never endorsed above 5x).');
    }
  }

  if (isDecimal(raw.entryMin) && isDecimal(raw.entryMax)) {
    if (decimal.compare(raw.entryMin, raw.entryMax) > 0) {
      errors.push('entryMin must be less than or equal to entryMax.');
    }
  }

  if (raw.status === 'entered') {
    if (!isDecimal(raw.actualEntryPrice)) {
      errors.push('status "entered" requires actualEntryPrice (decimal string).');
    }
    if (typeof raw.openedAt !== 'string' || raw.openedAt.length === 0) {
      errors.push('status "entered" requires openedAt (ISO timestamp string).');
    }
  }

  const draft: TradeIntentCreate = {
    instrument: String(raw.instrument ?? ''),
    marketType: raw.marketType as TradeMarketType,
    direction: raw.direction as TradeDirection,
    status: raw.status as TradeIntentStatus,
    entryType: raw.entryType as TradeEntryType,
    entryPrice: isDecimal(raw.entryPrice) ? raw.entryPrice : undefined,
    entryMin: isDecimal(raw.entryMin) ? raw.entryMin : undefined,
    entryMax: isDecimal(raw.entryMax) ? raw.entryMax : undefined,
    stopPrice: isDecimal(raw.stopPrice) ? raw.stopPrice : String(raw.stopPrice ?? ''),
    targets: Array.isArray(raw.targets)
      ? raw.targets.filter((t): t is string => isDecimal(t))
      : [],
    timeframe: raw.timeframe as TradeTimeframe,
    leverage: typeof raw.leverage === 'number' ? raw.leverage : undefined,
    positionNotional: isDecimal(raw.positionNotional) ? raw.positionNotional : undefined,
    collateral: isDecimal(raw.collateral) ? raw.collateral : undefined,
    liquidationPrice: isDecimal(raw.liquidationPrice) ? raw.liquidationPrice : undefined,
    marginMode:
      raw.marginMode === 'isolated' || raw.marginMode === 'cross' ? raw.marginMode : undefined,
    actualEntryPrice: isDecimal(raw.actualEntryPrice) ? raw.actualEntryPrice : undefined,
    openedAt: typeof raw.openedAt === 'string' ? raw.openedAt : undefined,
    thesis: typeof raw.thesis === 'string' ? raw.thesis : undefined,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : undefined,
    lifecycleState: typeof raw.lifecycleState === 'string' ? raw.lifecycleState : undefined,
  };

  const entryRef = resolveEntryReference(draft);
  if (entryRef && isDecimal(draft.stopPrice) && DIRECTIONS.has(draft.direction)) {
    if (draft.direction === 'long' && decimal.compare(draft.stopPrice, entryRef) >= 0) {
      errors.push(
        `Long stop (${draft.stopPrice}) must be below entry (${entryRef}). Move the stop below the entry reference.`,
      );
    }
    if (draft.direction === 'short' && decimal.compare(draft.stopPrice, entryRef) <= 0) {
      errors.push(
        `Short stop (${draft.stopPrice}) must be above entry (${entryRef}). Move the stop above the entry reference.`,
      );
    }
  } else if (!entryRef && errors.length === 0) {
    errors.push(
      'Provide entryPrice, entryMin/entryMax zone, or actualEntryPrice so stop and targets can be validated.',
    );
  }

  if (entryRef && draft.targets.length > 0 && DIRECTIONS.has(draft.direction)) {
    for (let i = 0; i < draft.targets.length; i += 1) {
      const target = draft.targets[i]!;
      if (draft.direction === 'long' && decimal.compare(target, entryRef) <= 0) {
        errors.push(
          `Long target[${i}] (${target}) must be above entry (${entryRef}).`,
        );
      }
      if (draft.direction === 'short' && decimal.compare(target, entryRef) >= 0) {
        errors.push(
          `Short target[${i}] (${target}) must be below entry (${entryRef}).`,
        );
      }
    }
    // Targets should be ordered in the trade direction (monotonic progress).
    for (let i = 1; i < draft.targets.length; i += 1) {
      const prev = draft.targets[i - 1]!;
      const curr = draft.targets[i]!;
      if (draft.direction === 'long' && decimal.compare(curr, prev) < 0) {
        errors.push(`targets must be ascending for longs (targets[${i}] < targets[${i - 1}]).`);
      }
      if (draft.direction === 'short' && decimal.compare(curr, prev) > 0) {
        errors.push(`targets must be descending for shorts (targets[${i}] > targets[${i - 1}]).`);
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: draft };
}
