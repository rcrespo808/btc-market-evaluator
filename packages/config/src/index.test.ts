import { describe, expect, it } from 'vitest';
import { EngineThresholds, loadConfig, resetConfigCache } from './index.js';

describe('config', () => {
  it('loads valid env', () => {
    resetConfigCache();
    const cfg = loadConfig({
      DATABASE_URL: 'postgresql://bme:bme@localhost:5432/btc_market_evaluator',
      DEMO_MODE: 'true',
    });
    expect(cfg.API_PORT).toBe(3001);
    expect(cfg.DEMO_MODE).toBe(true);
  });

  it('fails fast without DATABASE_URL when not demo', () => {
    resetConfigCache();
    expect(() => loadConfig({ DEMO_MODE: 'false' })).toThrow(/DATABASE_URL/);
  });

  it('allows missing DATABASE_URL in demo mode', () => {
    resetConfigCache();
    const cfg = loadConfig({ DEMO_MODE: 'true' });
    expect(cfg.DEMO_MODE).toBe(true);
  });

  it('caps leverage at 5', () => {
    expect(EngineThresholds.maxLeverage).toBe(5);
  });

  it('falls back to PORT for API_PORT when API_PORT is not set (Render, Heroku, etc.)', () => {
    resetConfigCache();
    const cfg = loadConfig({ DEMO_MODE: 'true', PORT: '10000' });
    expect(cfg.API_PORT).toBe(10000);
  });

  it('prefers an explicit API_PORT over PORT when both are set', () => {
    resetConfigCache();
    const cfg = loadConfig({ DEMO_MODE: 'true', PORT: '10000', API_PORT: '4001' });
    expect(cfg.API_PORT).toBe(4001);
  });
});
