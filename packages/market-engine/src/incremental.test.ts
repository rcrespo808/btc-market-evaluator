import { describe, expect, it } from 'vitest';
import {
  bookImbalance,
  createCvdState,
  createEmaState,
  createPriceKinematicsState,
  createRealizedVolState,
  createRollingDeltaState,
  createTradeFreqAccelState,
  createVelocityState,
  fundingPercentileApprox,
  oiChange,
  spreadBps,
  updateBasisAccel,
  updateCvd,
  updateEma,
  updateLiqVelocity,
  updatePriceKinematics,
  updateRealizedVol,
  updateRollingDelta,
  updateTradeFreqAccel,
} from './incremental.js';

describe('incremental features', () => {
  it('updates EMA and CVD from aggressor trades', () => {
    const ema = createEmaState(3);
    expect(updateEma(ema, 1)).toBe(1);
    expect(updateEma(ema, 2)).toBeCloseTo(1.5);
    expect(updateEma(ema, 3)).toBeCloseTo(2);

    const cvd = createCvdState();
    expect(updateCvd(cvd, 2, false)).toBe(2);
    expect(updateCvd(cvd, 1, true)).toBe(1);
  });

  it('rolls delta and trade-frequency acceleration', () => {
    const rolling = createRollingDeltaState(1_000);
    updateRollingDelta(rolling, 5, 100);
    updateRollingDelta(rolling, 3, 500);
    expect(updateRollingDelta(rolling, 1, 1_200)).toBe(4);

    const accel = createTradeFreqAccelState();
    expect(updateTradeFreqAccel(accel, 10)).toBeNull();
    expect(updateTradeFreqAccel(accel, 14)).toBe(4);
  });

  it('tracks liq velocity, basis accel, and price kinematics', () => {
    const liq = createVelocityState();
    updateLiqVelocity(liq, 0, 0);
    expect(updateLiqVelocity(liq, 1000, 1_000)).toBeCloseTo(1000);

    const basis = createVelocityState();
    updateBasisAccel(basis, 10, 0);
    updateBasisAccel(basis, 20, 1_000);
    expect(updateBasisAccel(basis, 40, 2_000)).not.toBeNull();

    const price = createPriceKinematicsState();
    updatePriceKinematics(price, 100, 0);
    const move = updatePriceKinematics(price, 110, 1_000);
    expect(move.velocity).toBeCloseTo(10);
  });

  it('computes spread, imbalance, OI change, funding percentile, realized vol', () => {
    expect(spreadBps(100, 100.1)).toBeCloseTo(9.995, 2);
    expect(bookImbalance(60, 40)).toBeCloseTo(0.2);
    expect(oiChange(110, 100)).toBeCloseTo(0.1);
    expect(fundingPercentileApprox([0.01, 0.02, 0.03], 0.02)).toBeCloseTo(66.66, 0);

    const vol = createRealizedVolState(3);
    updateRealizedVol(vol, 100);
    updateRealizedVol(vol, 101);
    updateRealizedVol(vol, 102);
    expect(updateRealizedVol(vol, 103)).not.toBeNull();
  });
});
