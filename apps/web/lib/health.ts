export type CollectorStatus = {
  connector: string;
  stream: string;
  status: string;
  lastEventAt: string | null;
  lastSuccessfulWriteAt?: string | null;
  reconnectCount?: number;
  duplicateCount?: number;
  lateEventCount?: number;
  gapCount?: number;
  clockDriftMs?: number | null;
  errorMessage?: string | null;
  updatedAt?: string;
};

export type HealthSnapshot = {
  status: 'healthy' | 'degraded' | 'unhealthy';
  database: 'connected' | 'unavailable';
  collectors: CollectorStatus[];
  /** Set when this snapshot reflects a real API failure rather than live or demo data. */
  error?: string;
};

export type DataQuality = {
  score: number;
  state: 'excellent' | 'good' | 'degraded' | 'poor' | 'unusable';
  missingStreams: string[];
  staleStreams: string[];
  updatedAt?: string;
  /** Set when this snapshot reflects a real API failure rather than live or demo data. */
  error?: string;
};

function apiBase(): string {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

const demoHealth: HealthSnapshot = {
  status: 'healthy',
  database: 'connected',
  collectors: [
    { connector: 'binance', stream: 'spot-trades', status: 'healthy', lastEventAt: new Date().toISOString() },
    { connector: 'binance', stream: 'futures-trades', status: 'healthy', lastEventAt: new Date().toISOString() },
    { connector: 'binance', stream: 'liquidations', status: 'healthy', lastEventAt: new Date().toISOString() },
    { connector: 'binance', stream: 'order-book', status: 'healthy', lastEventAt: new Date().toISOString() },
  ],
};

const demoDataQuality: DataQuality = {
  score: 96,
  state: 'excellent',
  missingStreams: [],
  staleStreams: [],
  updatedAt: new Date().toISOString(),
};

/**
 * Real (non-demo) failure snapshots. Unlike the demo fixtures above, these are never
 * mistaken for "everything is healthy" — production failures must be visible, not
 * silently masked by fake green data (see P2 truth-verification requirement).
 */
function unavailableHealth(reason: string): HealthSnapshot {
  return { status: 'unhealthy', database: 'unavailable', collectors: [], error: reason };
}

function unavailableDataQuality(reason: string): DataQuality {
  return { score: 0, state: 'unusable', missingStreams: [], staleStreams: [], error: reason };
}

export async function loadHealth(): Promise<HealthSnapshot> {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (demoMode) return demoHealth;
  try {
    const response = await fetch(`${apiBase()}/api/v1/health`, { cache: 'no-store' });
    if (!response.ok) return unavailableHealth(`API responded with ${response.status}.`);
    const json = (await response.json()) as { data: HealthSnapshot };
    return json.data;
  } catch (err) {
    return unavailableHealth(err instanceof Error ? err.message : 'API request failed.');
  }
}

export async function loadDataQuality(): Promise<DataQuality> {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (demoMode) return demoDataQuality;
  try {
    const response = await fetch(`${apiBase()}/api/v1/health/data-quality`, { cache: 'no-store' });
    if (!response.ok) return unavailableDataQuality(`API responded with ${response.status}.`);
    const json = (await response.json()) as { data: DataQuality };
    return json.data;
  } catch (err) {
    return unavailableDataQuality(err instanceof Error ? err.message : 'API request failed.');
  }
}
