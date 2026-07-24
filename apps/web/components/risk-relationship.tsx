import { Panel } from '@bme/ui';
import type { TradeIntentRow } from '../lib/trades';

function num(value: string | null | undefined): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function RiskRelationship({
  trade,
  proposalInvalidation,
}: {
  trade: TradeIntentRow;
  proposalInvalidation?: number | null;
}) {
  const entry = num(trade.entryPrice) ?? num(trade.actualEntryPrice) ?? (num(trade.entryMin) != null && num(trade.entryMax) != null ? (num(trade.entryMin)! + num(trade.entryMax)!) / 2 : null);
  const stop = num(trade.stopPrice);
  const invalidation = proposalInvalidation ?? stop;
  const liquidation = num(trade.liquidationPrice);
  const targets = trade.targets.map(num).filter((t): t is number => t != null);

  type Marker = { key: string; label: string; value: number | null; className: string };
  const candidateMarkers: Marker[] = [
    { key: 'liquidation', label: 'Liquidation', value: liquidation, className: 'liquidation' },
    { key: 'stop', label: 'Stop', value: stop, className: 'stop' },
    { key: 'invalidation', label: 'Invalidation', value: invalidation !== stop ? invalidation : null, className: 'invalidation' },
    { key: 'entry', label: 'Entry', value: entry, className: 'entry' },
    ...targets.map((t, i) => ({ key: `target-${i}`, label: `T${i + 1}`, value: t, className: 'target' })),
  ];
  const markers = candidateMarkers.filter(
    (m): m is Marker & { value: number } => m.value != null,
  );

  const dangerousOrdering =
    liquidation != null &&
    invalidation != null &&
    ((trade.direction === 'long' && liquidation >= invalidation) ||
      (trade.direction === 'short' && liquidation <= invalidation));

  if (markers.length === 0) {
    return (
      <Panel title="Risk relationship" eyebrow="Entry / stop / liquidation / targets">
        <p className="conclusion-copy">Not enough price data to render the risk relationship.</p>
      </Panel>
    );
  }

  const values = markers.map((m) => m.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pct = (value: number) => `${((value - min) / span) * 100}%`;

  return (
    <Panel title="Risk relationship" eyebrow="Entry / stop / invalidation / liquidation / targets">
      <div className="risk-relationship">
        <div className="risk-bar-track">
          {markers.map((marker) => (
            <span
              key={marker.key}
              className={`risk-marker ${marker.className}`}
              style={{ left: pct(marker.value) }}
            >
              {marker.label}
            </span>
          ))}
        </div>
      </div>
      {dangerousOrdering && (
        <p className="risk-warning">
          ⚠ Liquidation price sits at or before structural invalidation. Leverage risk dominates this trade's
          thesis — the position can be liquidated before the thesis is proven wrong.
        </p>
      )}
    </Panel>
  );
}
