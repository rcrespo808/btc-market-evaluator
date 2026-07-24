import { buildApp } from './app.js';

async function main(): Promise<void> {
  const { app, ctx } = await buildApp();
  await app.listen({ host: '0.0.0.0', port: ctx.config.API_PORT });
}

void main();
