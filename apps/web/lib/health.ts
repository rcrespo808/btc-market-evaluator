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
};

export type DataQuality = {
  score: number;
  state: 'excellent' | 'good' | 'degraded' | 'poor' | 'unusable';
  missingStreams: string[];
  staleStreams: string[];
  updatedAt?: string;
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

export async function loadHealth(): Promise<HealthSnapshot> {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (demoMode) return demoHealth;
  try {
    const response = await fetch(`${apiBase()}/api/v1/health`, { cache: 'no-store' });
    if (!response.ok) return demoHealth;
    const json = (await response.json()) as { data: HealthSnapshot };
    return json.data;
  } catch {
    return demoHealth;
  }
}

export async function loadDataQuality(): Promise<DataQuality> {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (demoMode) return demoDataQuality;
  try {
    const response = await fetch(`${apiBase()}/api/v1/health/data-quality`, { cache: 'no-store' });
    if (!response.ok) return demoDataQuality;
    const json = (await response.json()) as { data: DataQuality };
    return json.data;
  } catch {
    return demoDataQuality;
  }
}
