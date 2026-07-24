'use client';

import { Badge, Panel, StatusDot } from '@bme/ui';
import type { CollectorStatus, DataQuality, HealthSnapshot } from '../lib/health';
import { useRealtime } from '../lib/use-realtime';

const STREAM_IMPACT: Record<string, string> = {
  'spot-trades': 'Powers Flow, Structure, and spot-vs-futures signals.',
  'futures-trades': 'Powers Leverage Pressure and cross-market flow comparisons.',
  liquidations: 'Powers the Liquidations signal card and cascade detection.',
  'order-book': 'Powers microstructure quality used in entry timing.',
  'open-interest': 'Powers Leverage Pressure positioning scoring.',
  funding: 'Powers Leverage Pressure crowding detection.',
  'mark-price': 'Powers basis and liquidation-distance calculations.',
};

function statusTone(status: string): 'positive' | 'warning' | 'negative' {
  if (status === 'healthy') return 'positive';
  if (status === 'degraded') return 'warning';
  return 'negative';
}

export function SystemHealthPanel({
  initialHealth,
  initialDataQuality,
}: {
  initialHealth: HealthSnapshot;
  initialDataQuality: DataQuality;
}) {
  const realtime = useRealtime();
  const dataQuality: DataQuality = realtime.dataQuality
    ? {
        score: realtime.dataQuality.score,
        state: realtime.dataQuality.state,
        missingStreams: initialDataQuality.missingStreams,
        staleStreams: initialDataQuality.staleStreams,
        updatedAt: realtime.dataQuality.updatedAt,
      }
    : initialDataQuality;
  const collectors: CollectorStatus[] = realtime.collectorHealth.length
    ? realtime.collectorHealth
    : initialHealth.collectors;

  return (
    <>
      <Panel
        title="Overview"
        eyebrow="API, database, realtime"
        action={<Badge tone={initialHealth.status === 'healthy' ? 'positive' : initialHealth.status === 'degraded' ? 'warning' : 'negative'}>{initialHealth.status}</Badge>}
      >
        <dl className="collector-metrics" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
          <div>
            <dt>Database</dt>
            <dd>{initialHealth.database}</dd>
          </div>
          <div>
            <dt>Data quality</dt>
            <dd>
              {dataQuality.score}/100 · {dataQuality.state}
            </dd>
          </div>
          <div>
            <dt>Realtime connection</dt>
            <dd>
              <StatusDot tone={realtime.status === 'open' ? 'positive' : 'warning'} label={realtime.status} />
            </dd>
          </div>
        </dl>
        {dataQuality.missingStreams.length > 0 && (
          <p className="conclusion-copy conclusion-risk">Missing: {dataQuality.missingStreams.join(', ')}</p>
        )}
        {dataQuality.staleStreams.length > 0 && (
          <p className="conclusion-copy conclusion-risk">Stale: {dataQuality.staleStreams.join(', ')}</p>
        )}
        {initialHealth.error && (
          <p className="conclusion-copy conclusion-risk">API unreachable: {initialHealth.error}</p>
        )}
      </Panel>

      <div className="collector-grid">
        {collectors.map((collector) => (
          <Panel
            key={`${collector.connector}-${collector.stream}`}
            title={`${collector.connector}/${collector.stream}`}
            eyebrow="Collector stream"
            action={<Badge tone={statusTone(collector.status)}>{collector.status}</Badge>}
            className="collector-card"
          >
            <p className="conclusion-copy">{STREAM_IMPACT[collector.stream] ?? 'Feeds the evaluation engine.'}</p>
            <dl className="collector-metrics">
              <div>
                <dt>Last event</dt>
                <dd>{collector.lastEventAt ? new Date(collector.lastEventAt).toLocaleTimeString() : 'n/a'}</dd>
              </div>
              <div>
                <dt>Reconnects</dt>
                <dd>{collector.reconnectCount ?? 0}</dd>
              </div>
              <div>
                <dt>Gaps</dt>
                <dd>{collector.gapCount ?? 0}</dd>
              </div>
              <div>
                <dt>Late events</dt>
                <dd>{collector.lateEventCount ?? 0}</dd>
              </div>
            </dl>
            {collector.errorMessage && <p className="conclusion-copy conclusion-risk">{collector.errorMessage}</p>}
          </Panel>
        ))}
      </div>
    </>
  );
}
