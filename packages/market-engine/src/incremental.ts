/**
 * Incremental (online) feature updates for the real-time evaluation loop.
 * Pure helpers + small mutable state objects — complementary to batch features in features.ts.
 */

export type EmaState = {
  period: number;
  value: number | null;
  count: number;
};

export function createEmaState(period: number): EmaState {
  return { period, value: null, count: 0 };
}

export function updateEma(state: EmaState, sample: number): number {
  state.count += 1;
  if (state.value === null) {
    state.value = sample;
    return state.value;
  }
  if (state.count <= state.period) {
    // Seed with simple mean until warm
    state.value = state.value + (sample - state.value) / state.count;
    return state.value;
  }
  const alpha = 2 / (state.period + 1);
  state.value = sample * alpha + state.value * (1 - alpha);
  return state.value;
}

export type CvdState = { value: number };

export function createCvdState(initial = 0): CvdState {
  return { value: initial };
}

/** buyerMaker true → aggressive sell (subtract quantity). */
export function updateCvd(state: CvdState, quantity: number, buyerMaker: boolean): number {
  state.value += buyerMaker ? -quantity : quantity;
  return state.value;
}

export type RollingDeltaState = {
  windowMs: number;
  samples: Array<{ atMs: number; delta: number }>;
  sum: number;
};

export function createRollingDeltaState(windowMs: number): RollingDeltaState {
  return { windowMs, samples: [], sum: 0 };
}

export function updateRollingDelta(
  state: RollingDeltaState,
  delta: number,
  atMs: number,
): number {
  state.samples.push({ atMs, delta });
  state.sum += delta;
  const cutoff = atMs - state.windowMs;
  while (state.samples.length && state.samples[0]!.atMs < cutoff) {
    const removed = state.samples.shift()!;
    state.sum -= removed.delta;
  }
  return state.sum;
}

export type TradeFreqAccelState = {
  previousFrequency: number | null;
  acceleration: number | null;
};

export function createTradeFreqAccelState(): TradeFreqAccelState {
  return { previousFrequency: null, acceleration: null };
}

export function updateTradeFreqAccel(
  state: TradeFreqAccelState,
  frequency: number,
): number | null {
  state.acceleration =
    state.previousFrequency === null ? null : frequency - state.previousFrequency;
  state.previousFrequency = frequency;
  return state.acceleration;
}

export type VelocityState = {
  previousValue: number | null;
  previousAtMs: number | null;
  velocity: number | null;
  acceleration: number | null;
  previousVelocity: number | null;
};

export function createVelocityState(): VelocityState {
  return {
    previousValue: null,
    previousAtMs: null,
    velocity: null,
    acceleration: null,
    previousVelocity: null,
  };
}

/** First derivative (per second) and second derivative of a scalar series. */
export function updateVelocity(state: VelocityState, value: number, atMs: number): VelocityState {
  if (state.previousValue !== null && state.previousAtMs !== null) {
    const dtSec = (atMs - state.previousAtMs) / 1000;
    if (dtSec > 0) {
      const velocity = (value - state.previousValue) / dtSec;
      state.acceleration =
        state.previousVelocity === null ? null : (velocity - state.previousVelocity) / dtSec;
      state.previousVelocity = velocity;
      state.velocity = velocity;
    }
  }
  state.previousValue = value;
  state.previousAtMs = atMs;
  return state;
}

export function updateLiqVelocity(
  state: VelocityState,
  notional: number,
  atMs: number,
): number | null {
  updateVelocity(state, notional, atMs);
  return state.velocity;
}

export function updateBasisAccel(
  state: VelocityState,
  basisBps: number,
  atMs: number,
): number | null {
  updateVelocity(state, basisBps, atMs);
  return state.acceleration;
}

export function spreadBps(bestBid: number, bestAsk: number): number | null {
  if (!(bestBid > 0) || !(bestAsk > 0) || bestAsk < bestBid) return null;
  const mid = (bestBid + bestAsk) / 2;
  return ((bestAsk - bestBid) / mid) * 10_000;
}

export function bookImbalance(bidQty: number, askQty: number): number {
  const total = bidQty + askQty;
  if (total <= 0) return 0;
  return (bidQty - askQty) / total;
}

export function oiChange(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return (current - previous) / previous;
}

/** Approximate percentile of the latest sample in a rolling buffer (0–100). */
export function fundingPercentileApprox(history: number[], latest: number): number | null {
  if (!history.length) return null;
  return (history.filter((value) => value <= latest).length / history.length) * 100;
}

export type RealizedVolState = {
  window: number;
  logReturns: number[];
  previousClose: number | null;
  value: number | null;
};

export function createRealizedVolState(window: number): RealizedVolState {
  return { window, logReturns: [], previousClose: null, value: null };
}

export function updateRealizedVol(state: RealizedVolState, close: number): number | null {
  if (state.previousClose !== null && state.previousClose > 0 && close > 0) {
    state.logReturns.push(Math.log(close / state.previousClose));
    if (state.logReturns.length > state.window) state.logReturns.shift();
    if (state.logReturns.length >= 2) {
      const mean =
        state.logReturns.reduce((sum, value) => sum + value, 0) / state.logReturns.length;
      const variance =
        state.logReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
        state.logReturns.length;
      state.value = Math.sqrt(variance) * Math.sqrt(state.window) * 100;
    }
  }
  state.previousClose = close;
  return state.value;
}

export type PriceKinematicsState = VelocityState;

export function createPriceKinematicsState(): PriceKinematicsState {
  return createVelocityState();
}

export function updatePriceKinematics(
  state: PriceKinematicsState,
  price: number,
  atMs: number,
): { velocity: number | null; acceleration: number | null } {
  updateVelocity(state, price, atMs);
  return { velocity: state.velocity, acceleration: state.acceleration };
}
