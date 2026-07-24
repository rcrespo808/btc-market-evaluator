import Link from 'next/link';
import { Badge, Card, Panel, ScoreBar, StatusDot } from '@bme/ui';
import type { Evaluation } from '../lib/evaluation';
import { MarketChart } from './market-chart';

const arrow = (direction: string) => (direction === 'bullish' ? '↑' : direction === 'bearish' ? '↓' : '↔');
const money = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

export function Dashboard({ evaluation, frozen = false }: { evaluation: Evaluation; frozen?: boolean }) {
  const demo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  return (
    <main className="shell">
      {demo && (
        <aside className="demo-banner" role="status">
          <strong>Demo mode</strong>
          <span>Illustrative market data — not connected to a live evaluation engine.</span>
        </aside>
      )}
      {frozen && (
        <aside className="frozen-banner" role="status">
          <strong>Frozen evaluation</strong>
          <span>This proposal preserves the original engine output and is never recomputed.</span>
        </aside>
      )}
      <header className="topbar">
        <Link href="/" className="wordmark" aria-label="BTC Market Evaluator home">
          <span>⌁</span>BME <small>OBSERVATORY</small>
        </Link>
        <nav aria-label="Primary navigation">
          <Link href="/">Dashboard</Link>
          <Link href="/history">History</Link>
        </nav>
        <StatusDot tone="positive" label="System nominal" />
      </header>
      <section className="instrument-header" aria-label="Market instrument summary">
        <div className="instrument">
          <p className="eyebrow">Instrument / perpetual</p>
          <h1>{evaluation.symbol}</h1>
          <span>Bitcoin / Tether</span>
        </div>
        <Metric label="Spot" value={money(evaluation.spot)} />
        <Metric label="Futures" value={money(evaluation.futures)} />
        <Metric label="Mark price" value={money(evaluation.mark)} />
        <Metric label="Basis" value={`${evaluation.basis > 0 ? '+' : ''}${evaluation.basis.toFixed(3)}%`} />
        <div className="header-status">
          <StatusDot tone="positive" label="Data quality · good" />
          <StatusDot tone="positive" label="Collector · live" />
          <span>Live evaluation</span>
          <span>Engine 0.1.0</span>
        </div>
      </section>
      <section className="state-strip" aria-label="Market state">
        <State label="Structural" value={evaluation.structural} />
        <State label="Tactical" value={evaluation.tactical} />
        <State label="Positioning" value={evaluation.positioning} />
        <State label="Flow" value={evaluation.flow} />
        <State label="Volatility" value={evaluation.volatility} />
        <State label="Tradeability" value={evaluation.tradeability} />
        <State label="Confidence" value={`${evaluation.confidence}/100`} />
        <State label="Risk" value={evaluation.risk} />
      </section>
      <section className="dashboard-grid">
        <div className="primary-column">
          <Panel
            title="Market map"
            eyebrow="Active evaluation"
            action={<Badge tone="warning">{evaluation.proposal.status}</Badge>}
          >
            <MarketChart levels={evaluation.chartLevels} />
          </Panel>
          <section className="dimensions" aria-label="Dimension scores">
            {evaluation.dimensions.map((dimension) => (
              <Card className="dimension-card" key={dimension.key}>
                <div className="dimension-heading">
                  <div>
                    <p className="eyebrow">{dimension.key}</p>
                    <h2>
                      {arrow(dimension.direction)} {dimension.label}
                    </h2>
                  </div>
                  <span className="direction-text">{dimension.direction}</span>
                </div>
                <ScoreBar value={dimension.score} label={`${dimension.key} score`} />
                <p>{dimension.explanation}</p>
                <dl>
                  <div>
                    <dt>Supports</dt>
                    <dd>{dimension.support}</dd>
                  </div>
                  <div>
                    <dt>Contradicts</dt>
                    <dd>{dimension.contradict}</dd>
                  </div>
                </dl>
                <Link className="evidence-link" href={`#evidence-${dimension.key.toLowerCase()}`}>
                  View evidence <span aria-hidden>→</span>
                </Link>
              </Card>
            ))}
          </section>
        </div>
        <aside className="side-column">
          <DecisionFramework evaluation={evaluation} />
          <Evidence supports={evaluation.supports} contradicts={evaluation.contradicts} />
        </aside>
      </section>
      <p className="confidence-note">
        Confidence reflects evidence coherence, not guaranteed probability.
      </p>
      <footer>
        <span>BTC Market Evaluator</span>
        <span>Analytical tool only · No trade execution · Not financial advice.</span>
        <span>Engine snapshot 0.1.0</span>
      </footer>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function State({ label, value }: { label: string; value: string }) {
  return (
    <div className="state">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function DecisionFramework({ evaluation }: { evaluation: Evaluation }) {
  const { proposal, entryEvaluation, ifThen, scenarios } = evaluation;
  const directionLabel =
    proposal.direction === 'long' ? 'Long' : proposal.direction === 'short' ? 'Short' : 'No trade';
  const badgeTone =
    proposal.direction === 'none' || proposal.status.toLowerCase().includes('no')
      ? 'warning'
      : proposal.direction === 'long'
        ? 'positive'
        : 'negative';
  const entryTone =
    entryEvaluation.status === 'active'
      ? 'positive'
      : entryEvaluation.status === 'watching'
        ? 'warning'
        : 'neutral';

  return (
    <Panel
      title="Decision framework"
      eyebrow="Position · conditions · scenarios"
      action={<Badge tone={badgeTone}>{proposal.status}</Badge>}
    >
      <div className="decision-framework" data-testid="proposal-panel">
        <section className="decision-block">
          <p className="eyebrow">Position proposal</p>
          <p className="proposal-direction" data-testid="no-trade-proposal">
            {directionLabel} <span>{proposal.setup}</span>
          </p>
          <p className="proposal-reason">{proposal.reason}</p>
          <dl className="proposal-fields">
            <div>
              <dt>Setup</dt>
              <dd>{proposal.setup}</dd>
            </div>
            <div>
              <dt>Leverage</dt>
              <dd>{proposal.leverage}</dd>
            </div>
            <div>
              <dt>Entry</dt>
              <dd>{proposal.entry}</dd>
            </div>
            <div>
              <dt>Invalidation</dt>
              <dd>{proposal.invalidation}</dd>
            </div>
            <div>
              <dt>Targets</dt>
              <dd>{proposal.targets.join(' · ')}</dd>
            </div>
            <div>
              <dt>R:R</dt>
              <dd>{proposal.rewardRisk == null ? 'n/a' : `${proposal.rewardRisk.toFixed(2)}x`}</dd>
            </div>
          </dl>
        </section>

        <section className="decision-block">
          <div className="decision-block-heading">
            <p className="eyebrow">Entry / position evaluation</p>
            <Badge tone={entryTone}>{entryEvaluation.status}</Badge>
          </div>
          <dl className="proposal-fields">
            <div>
              <dt>Activation</dt>
              <dd>{entryEvaluation.activation}</dd>
            </div>
            <div>
              <dt>Risk class</dt>
              <dd>{entryEvaluation.riskClass.replaceAll('_', ' ')}</dd>
            </div>
            <div>
              <dt>Dist. to invalidation</dt>
              <dd>
                {entryEvaluation.distanceToInvalidationPct == null
                  ? 'n/a'
                  : `${entryEvaluation.distanceToInvalidationPct.toFixed(2)}%`}
              </dd>
            </div>
            <div>
              <dt>Tradeability</dt>
              <dd>{evaluation.tradeability}</dd>
            </div>
          </dl>
        </section>

        <section className="decision-block">
          <p className="eyebrow">If / then conditions</p>
          <ol className="if-then-list">
            {ifThen.map((rule) => (
              <li key={`${rule.when}-${rule.then}`}>
                <strong>If</strong> {rule.when}
                <span>
                  <strong>Then</strong> {rule.then}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="decision-block">
          <p className="eyebrow">Scenario paths</p>
          <div className="scenarios">
            {scenarios.map((scenario) => (
              <article
                key={scenario.name}
                data-hint={scenario.probabilityHint ?? 'base'}
                className={scenario.probabilityHint === 'favored' ? 'favored' : undefined}
              >
                <div className="scenario-heading">
                  <h3>{scenario.name}</h3>
                  {scenario.probabilityHint ? (
                    <span className="scenario-hint">{scenario.probabilityHint}</span>
                  ) : null}
                </div>
                <dl>
                  <div>
                    <dt>Trigger</dt>
                    <dd>{scenario.trigger}</dd>
                  </div>
                  <div>
                    <dt>Path</dt>
                    <dd>{scenario.path}</dd>
                  </div>
                  <div>
                    <dt>Invalidation</dt>
                    <dd>{scenario.invalidation}</dd>
                  </div>
                  <div>
                    <dt>Levels</dt>
                    <dd>{scenario.levels}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      </div>
    </Panel>
  );
}

function Evidence({
  supports,
  contradicts,
}: {
  supports: Evaluation['supports'];
  contradicts: Evaluation['contradicts'];
}) {
  return (
    <Panel title="Evidence ledger" eyebrow="Weighted signals">
      <div data-testid="evidence-panel" className="evidence-grid">
        <EvidenceList title="↑ Supports" items={supports} tone="support" />
        <EvidenceList title="↓ Contradicts" items={contradicts} tone="contradict" />
      </div>
    </Panel>
  );
}
function EvidenceList({
  title,
  items,
  tone: listTone,
}: {
  title: string;
  items: Evaluation['supports'];
  tone: string;
}) {
  return (
    <section className={`evidence-list ${listTone}`}>
      <h3>{title}</h3>
      {items.map((item) => (
        <article key={item.signal}>
          <div>
            <strong>{item.signal}</strong>
            <span>{item.timeframe}</span>
          </div>
          <p>{item.explanation}</p>
          <small>
            Contribution {item.contribution > 0 ? '+' : ''}
            {item.contribution.toFixed(2)}
          </small>
        </article>
      ))}
    </section>
  );
}
