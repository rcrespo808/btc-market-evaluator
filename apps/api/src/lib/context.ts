import { loadConfig, resetConfigCache, type AppConfig } from '@bme/config';
import { createDb, instruments, type Database } from '@bme/database';

export interface AppHealth {
  databaseAvailable: boolean;
  databaseHasData: boolean;
}

export interface AppContext {
  config: AppConfig;
  db: Database;
  health: AppHealth;
}

/** Builds a fresh, isolated app context. Safe to call multiple times (e.g. once per test). */
export function createContext(env: NodeJS.ProcessEnv = process.env): AppContext {
  resetConfigCache();
  const config = loadConfig(env);
  const db = createDb(config.DATABASE_URL);
  return {
    config,
    db,
    health: { databaseAvailable: false, databaseHasData: false },
  };
}

export async function probeDatabase(ctx: AppContext): Promise<void> {
  try {
    const rows = await ctx.db.select({ id: instruments.id }).from(instruments).limit(1);
    ctx.health.databaseAvailable = true;
    ctx.health.databaseHasData = rows.length > 0;
  } catch {
    ctx.health.databaseAvailable = false;
    ctx.health.databaseHasData = false;
  }
}
