import { describe, expect, it } from 'vitest';
import { demoInstrument, demoMarketStates, demoProposals } from './demo/fixtures.js';

describe('demo fixtures', () => {
  it('includes eight market scenarios', () => {
    expect(demoMarketStates).toHaveLength(8);
  });

  it('labels BTCUSDT instrument', () => {
    expect(demoInstrument.symbol).toBe('BTCUSDT');
  });

  it('includes no_trade proposals', () => {
    expect(demoProposals.some((p) => p.status === 'no_trade')).toBe(true);
  });
});
