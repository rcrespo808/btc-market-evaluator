import { Panel } from '@bme/ui';
import type { RecentChange } from '../lib/evaluation';

function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function RecentChanges({ changes }: { changes: RecentChange[] }) {
  return (
    <Panel title="Recent changes" eyebrow="Meaningful transitions only" className="recent-changes">
      {changes.length === 0 ? (
        <p className="conclusion-copy">No meaningful state transitions in the recent window.</p>
      ) : (
        <ol className="change-list">
          {changes.map((change) => (
            <li key={`${change.at}-${change.fields.join(',')}`}>
              <span className="change-time">{relativeTime(change.at)}</span>
              <span className="change-summary">{change.summary}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
