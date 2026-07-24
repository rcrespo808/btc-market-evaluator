export type LogLevel = 'info' | 'warn' | 'error';

/** Structured single-line JSON logger shared across the collector service. */
export function log(level: LogLevel, message: string, details: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    level,
    message,
    service: 'collector',
    at: new Date().toISOString(),
    ...details,
  });
  if (level === 'error') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}
