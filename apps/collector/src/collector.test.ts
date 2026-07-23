import { describe, expect, it, beforeEach } from 'vitest';
import { resetConfigCache } from '@bme/config';
import { BinanceCollector } from './collector.js';

describe('collector demo health', () => {
  beforeEach(() => {
    resetConfigCache();
    process.env.DEMO_MODE = 'true';
  });

  it('reports ready in demo mode', async () => {
    const collector = new BinanceCollector();
    await collector.start();
    const health = collector.health();
    expect(health.demo).toBe(true);
    expect(health.ready).toBe(true);
    await collector.stop();
  });
});
