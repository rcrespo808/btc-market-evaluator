import type { HTMLAttributes, ReactNode } from 'react';
import './styles.css';

type Tone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info';

export function Card({ className = '', children, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={`bme-card ${className}`} {...props}>{children}</section>;
}

export function Panel({ title, eyebrow, action, children, className = '' }: {
  title: string; eyebrow?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <Card className={`bme-panel ${className}`}>
    <header className="bme-panel__header">
      <div>{eyebrow && <p className="bme-eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>
      {action}
    </header>
    {children}
  </Card>;
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`bme-badge bme-badge--${tone}`}>{children}</span>;
}

export function StatusDot({ tone = 'neutral', label }: { tone?: Tone; label: string }) {
  return <span className={`bme-status bme-status--${tone}`}><span aria-hidden="true" className="bme-status__dot" />{label}</span>;
}

export function ScoreBar({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(-100, Math.min(100, value));
  const width = Math.abs(clamped) / 2;
  const tone = clamped > 10 ? 'positive' : clamped < -10 ? 'negative' : 'neutral';
  return <div className="bme-score" aria-label={`${label}: ${clamped}`}>
    <div className="bme-score__track"><span className="bme-score__midpoint" /><span className={`bme-score__fill bme-score__fill--${tone}`} style={{ width: `${width}%`, left: clamped >= 0 ? '50%' : `${50 - width}%` }} /></div>
    <span className="bme-score__value">{clamped > 0 ? '+' : ''}{clamped}</span>
  </div>;
}
