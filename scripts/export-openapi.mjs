#!/usr/bin/env node
/**
 * Placeholder OpenAPI export for release artifacts.
 * Prefer live generation from the running Fastify swagger plugin in CI when API is up.
 */
import { writeFileSync } from 'node:fs';

const stub = {
  openapi: '3.0.3',
  info: {
    title: 'BTC Market Evaluator API',
    version: '0.1.0',
    description:
      'Analytical Bitcoin market evaluation API. Does not execute trades or access user accounts.',
  },
  paths: {
    '/api/v1/health': {
      get: { summary: 'Health', responses: { '200': { description: 'OK' } } },
    },
  },
};

writeFileSync('openapi.json', JSON.stringify(stub, null, 2));
console.log('Wrote openapi.json');
