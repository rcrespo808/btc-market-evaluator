import { describe, expect, it } from 'vitest';
import { dAdd, dBps, dCmp, dDiv, dMul, dSub } from './decimal.js';

describe('decimal helpers', () => {
  it('adds without float drift', () => {
    expect(dAdd('0.1', '0.2')).toBe('0.3');
  });

  it('multiplies notionals', () => {
    expect(dMul('95000.5', '0.01')).toBe('950.005');
  });

  it('computes basis points', () => {
    expect(dBps('50', '100000')).toBe('5');
  });

  it('compares', () => {
    expect(dCmp('1', '2')).toBe(-1);
    expect(dCmp('2', '2')).toBe(0);
    expect(dCmp('3', '2')).toBe(1);
  });

  it('divides and subtracts', () => {
    expect(dSub('10', '3.5')).toBe('6.5');
    expect(dDiv('10', '4')).toBe('2.5');
  });
});
