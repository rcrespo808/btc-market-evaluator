import { buildApp } from './app.js';

async function main(): Promise<void> {
  const { app, ctx } = await buildApp();
  await app.listen({ host: '0.0.0.0', port: ctx.config.API_PORT });

  const shutdown = async (signal: NodeJS.Signals) => {
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

void main();
