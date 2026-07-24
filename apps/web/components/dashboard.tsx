import { Badge, Panel } from '@bme/ui';
import type { Evaluation, RecentChange } from '../lib/evaluation';
import type { DataQuality, HealthSnapshot } from '../lib/health';
import { DemoBanner } from './demo-banner';
import { DashboardHeader } from './dashboard-header';
import { PrimaryMarketConclusion } from './market-conclusion';
import { SignalCards } from './signal-cards';
import { SpotVsFutures } from './spot-vs-futures';
import { RecentChanges } from './recent-changes';
import { DataHealthWidget } from './data-health';
import { MarketChart } from './market-chart';
import { Topbar } from './topbar';

export function Dashboard({
  evaluation,
  health,
  dataQuality,
  recentChanges,
  frozen = false,
}: {
  evaluation: Evaluation;
  health: HealthSnapshot;
  dataQuality: DataQuality;
  recentChanges: RecentChange[];
  frozen?: boolean;
}) {
  return (
    <main className="shell">
      <DemoBanner />
      {frozen && (
        <aside className="frozen-banner" role="status">
          <strong>Frozen evaluation</strong>
          <span>This proposal preserves the original engine output and is never recomputed.</span>
        </aside>
      )}
      <Topbar active="dashboard" />
      <DashboardHeader evaluation={evaluation} />
      <section className="dashboard-grid">
        <div className="primary-column">
          <PrimaryMarketConclusion evaluation={evaluation} />
          <SignalCards dimensions={evaluation.dimensions} />
          <div className="split-row">
            <SpotVsFutures evaluation={evaluation} />
            <RecentChanges changes={recentChanges} />
          </div>
          <Panel
            title="Market chart"
            eyebrow="Active evaluation"
            action={<Badge tone="warning">{evaluation.proposal.status}</Badge>}
          >
            <MarketChart levels={evaluation.chartLevels} />
          </Panel>
        </div>
        <aside className="side-column">
          <DataHealthWidget initialHealth={health} initialDataQuality={dataQuality} />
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
        <span>Engine snapshot 0.2.0</span>
      </footer>
    </main>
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
      <details className="evidence-details" open>
        <summary>
          Position proposal <span aria-hidden>→</span>
        </summary>
        <div className="decision-framework" data-testid="proposal-panel">
          <section className="decision-block">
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
      </details>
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
      <details className="evidence-details">
        <summary>
          View supports / contradicts <span aria-hidden>→</span>
        </summary>
        <div data-testid="evidence-panel" className="evidence-grid">
          <EvidenceList title="↑ Supports" items={supports} tone="support" />
          <EvidenceList title="↓ Contradicts" items={contradicts} tone="contradict" />
        </div>
      </details>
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

