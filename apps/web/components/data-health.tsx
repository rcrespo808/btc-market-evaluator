'use client';

import { Badge, Panel } from '@bme/ui';
import type { CollectorStatus, DataQuality, HealthSnapshot } from '../lib/health';
import { useRealtime } from '../lib/use-realtime';

type OverallLevel = 'live' | 'good' | 'degraded' | 'offline';

const LEVEL_COPY: Record<OverallLevel, { label: string; tone: 'positive' | 'warning' | 'negative' }> = {
  live: { label: 'Live', tone: 'positive' },
  good: { label: 'Good', tone: 'positive' },
  degraded: { label: 'Degraded', tone: 'warning' },
  offline: { label: 'Offline', tone: 'negative' },
};

const STREAM_IMPACT: Record<string, string> = {
  'spot-trades': 'Powers flow, structure, and spot-vs-futures signals. Loss degrades Flow and Structure confidence.',
  'futures-trades': 'Powers leverage/positioning and cross-market flow comparisons.',
  liquidations: 'Powers the Liquidations signal card and cascade/exhaustion detection.',
  'order-book': 'Powers microstructure quality checks used across entry timing evaluation.',
  'open-interest': 'Powers Leverage Pressure positioning scoring.',
  funding: 'Powers Leverage Pressure crowding detection.',
  'mark-price': 'Powers basis and liquidation-distance calculations for active trades.',
};

function overallLevel(dataQuality: DataQuality, wsOpen: boolean): OverallLevel {
  if (dataQuality.state === 'unusable') return 'offline';
  if (!wsOpen) return dataQuality.state === 'excellent' || dataQuality.state === 'good' ? 'good' : 'degraded';
  if (dataQuality.state === 'excellent') return 'live';
  if (dataQuality.state === 'good') return 'good';
  return 'degraded';
}

function streamImpact(stream: string): string {
  return STREAM_IMPACT[stream] ?? 'Feeds into the evaluation engine; sustained loss reduces data-quality score.';
}

export function DataHealthWidget({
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
  const level = overallLevel(dataQuality, realtime.status === 'open');
  const copy = LEVEL_COPY[level];

  return (
    <Panel
      title="Data health"
      eyebrow="Collector &amp; feed status"
      action={<Badge tone={copy.tone}>{copy.label}</Badge>}
      className="data-health"
    >
      <p className="conclusion-copy">
        Quality score {dataQuality.score}/100 · Realtime connection {realtime.status}
      </p>
      <details className="evidence-details" open={level !== 'live' && level !== 'good'}>
        <summary>
          Stream details <span aria-hidden>→</span>
        </summary>
        <ul className="stream-list">
          {collectors.map((collector) => {
            const healthy = collector.status === 'healthy';
            return (
              <li key={`${collector.connector}-${collector.stream}`} className="stream-row">
                <div className="stream-row-heading">
                  <span>
                    {collector.connector}/{collector.stream}
                  </span>
                  <Badge tone={healthy ? 'positive' : 'negative'}>{collector.status}</Badge>
                </div>
                <p className="conclusion-copy">{streamImpact(collector.stream)}</p>
                {collector.lastEventAt && (
                  <p className="stream-meta">Last event {new Date(collector.lastEventAt).toLocaleTimeString()}</p>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    </Panel>
  );
}
