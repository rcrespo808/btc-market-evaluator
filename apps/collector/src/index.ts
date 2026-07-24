import Fastify from 'fastify';
import { loadConfig } from '@bme/config';
import { BinanceCollector, waitForShutdown } from './collector.js';

const config = loadConfig();
const collector = new BinanceCollector();
const app = Fastify({ logger: { level: config.LOG_LEVEL } });

app.get('/live', async () => {
  const health = collector.health();
  return health.live ? { status: 'live', ...health } : { status: 'stopping', ...health };
});

app.get('/ready', async (_request, reply) => {
  const health = collector.health();
  return health.ready
    ? { status: 'ready', ...health }
    : reply.code(503).send({ status: 'not_ready', ...health });
});

app.get('/metrics', async () => collector.health().metrics);

async function main() {
  await collector.start();
  await app.listen({ host: '0.0.0.0', port: config.COLLECTOR_PORT });
  await waitForShutdown(collector);
}

void main().catch((error: unknown) => {
  process.stderr.write(`${JSON.stringify({ level: 'fatal', service: 'collector', message: error instanceof Error ? error.message : 'startup failed' })}\n`);
  process.exit(1);
});
