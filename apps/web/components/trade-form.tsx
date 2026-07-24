'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Card } from '@bme/ui';
import { ApiError } from '../lib/api';
import { createTrade, type TradeDraft } from '../lib/trades';

type FormState = {
  direction: 'long' | 'short';
  marketType: 'spot' | 'perpetual';
  status: 'idea' | 'planned' | 'entered';
  timeframe: 'scalp' | 'intraday' | 'swing';
  entryMode: 'price' | 'zone';
  entryPrice: string;
  entryMin: string;
  entryMax: string;
  stopPrice: string;
  targets: string[];
  actualEntryPrice: string;
  openedAt: string;
  leverage: string;
  positionNotional: string;
  collateral: string;
  liquidationPrice: string;
  marginMode: '' | 'isolated' | 'cross';
  thesis: string;
};

const initialState: FormState = {
  direction: 'long',
  marketType: 'spot',
  status: 'idea',
  timeframe: 'swing',
  entryMode: 'price',
  entryPrice: '',
  entryMin: '',
  entryMax: '',
  stopPrice: '',
  targets: [''],
  actualEntryPrice: '',
  openedAt: '',
  leverage: '',
  positionNotional: '',
  collateral: '',
  liquidationPrice: '',
  marginMode: '',
  thesis: '',
};

const STEPS = ['Direction & type', 'Levels', 'Sizing & thesis'] as const;

function num(value: string): number | null {
  const n = Number(value);
  return value.trim() !== '' && Number.isFinite(n) ? n : null;
}

function LevelPreview({ state }: { state: FormState }) {
  const entry = state.entryMode === 'zone' ? num(state.entryMin) ?? num(state.entryMax) : num(state.entryPrice);
  const stop = num(state.stopPrice);
  const targets = state.targets.map(num).filter((t): t is number => t != null);
  const values = [entry, stop, ...targets].filter((v): v is number => v != null);
  if (values.length === 0) {
    return <p className="form-field-hint">Enter prices to preview the level structure.</p>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pct = (value: number) => `${((value - min) / span) * 100}%`;

  const rows: Array<{ label: string; value: number | null; className: string }> = [
    { label: 'Stop', value: stop, className: 'stop' },
    { label: 'Entry', value: entry, className: 'entry' },
    ...targets.map((t, i) => ({ label: `Target ${i + 1}`, value: t, className: 'target' })),
  ];

  return (
    <div className="level-preview" aria-label="Level structure preview">
      {rows.map(
        (row) =>
          row.value != null && (
            <div className="level-preview-row" key={row.label}>
              <span>{row.label}</span>
              <div className="level-preview-bar">
                <span
                  className="level-preview-marker"
                  style={{ left: pct(row.value) }}
                  data-kind={row.className}
                />
              </div>
              <span>{row.value.toLocaleString('en-US', { maximumFractionDigits: 1 })}</span>
            </div>
          ),
      )}
    </div>
  );
}

export function TradeForm() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [state, setState] = useState<FormState>(initialState);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setState((prev) => ({ ...prev, [key]: value }));

  const addTarget = () => {
    if (state.targets.length >= 3) return;
    setState((prev) => ({ ...prev, targets: [...prev.targets, ''] }));
  };
  const removeTarget = (index: number) => {
    setState((prev) => ({ ...prev, targets: prev.targets.filter((_, i) => i !== index) }));
  };
  const updateTarget = (index: number, value: string) => {
    setState((prev) => ({ ...prev, targets: prev.targets.map((t, i) => (i === index ? value : t)) }));
  };

  const canAdvance = useMemo(() => {
    if (step === 0) return true;
    if (step === 1) {
      const hasEntry = state.entryMode === 'zone' ? state.entryMin && state.entryMax : state.entryPrice;
      return Boolean(hasEntry && state.stopPrice && state.targets.some((t) => t.trim() !== ''));
    }
    return true;
  }, [step, state]);

  const buildDraft = (): TradeDraft => ({
    instrument: 'BTCUSDT',
    marketType: state.marketType,
    direction: state.direction,
    status: state.status,
    entryType: state.entryMode === 'zone' ? 'zone' : state.status === 'entered' ? 'market' : 'limit',
    ...(state.entryMode === 'zone'
      ? { entryMin: state.entryMin, entryMax: state.entryMax }
      : { entryPrice: state.entryPrice }),
    stopPrice: state.stopPrice,
    targets: state.targets.filter((t) => t.trim() !== ''),
    timeframe: state.timeframe,
    ...(state.leverage ? { leverage: Number(state.leverage) } : {}),
    ...(state.positionNotional ? { positionNotional: state.positionNotional } : {}),
    ...(state.collateral ? { collateral: state.collateral } : {}),
    ...(state.liquidationPrice ? { liquidationPrice: state.liquidationPrice } : {}),
    ...(state.marginMode ? { marginMode: state.marginMode } : {}),
    ...(state.status === 'entered' ? { actualEntryPrice: state.actualEntryPrice, openedAt: state.openedAt || new Date().toISOString() } : {}),
    ...(state.thesis ? { thesis: state.thesis } : {}),
  });

  const handleSubmit = async () => {
    setSubmitting(true);
    setErrors([]);
    try {
      const created = await createTrade(buildDraft());
      router.push(`/trades/${created.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        const formErrors = (error.details as { details?: { formErrors?: string[] } } | undefined)?.details
          ?.formErrors;
        setErrors(formErrors && formErrors.length > 0 ? formErrors : [error.message]);
      } else {
        setErrors(['Unexpected error creating the trade.']);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="trade-form-shell">
      <ol className="form-steps-nav">
        {STEPS.map((label, index) => (
          <li key={label}>
            <span className={`form-step-pill ${index === step ? 'active' : ''} ${index < step ? 'done' : ''}`}>
              {index + 1}. {label}
            </span>
          </li>
        ))}
      </ol>

      <Card className="trade-form-card">
        {step === 0 && (
          <>
            <div className="form-field">
              <span>Direction</span>
              <div className="direction-toggle">
                <button
                  type="button"
                  className={`long ${state.direction === 'long' ? 'active' : ''}`}
                  onClick={() => update('direction', 'long')}
                >
                  Long
                </button>
                <button
                  type="button"
                  className={`short ${state.direction === 'short' ? 'active' : ''}`}
                  onClick={() => update('direction', 'short')}
                >
                  Short
                </button>
              </div>
            </div>
            <div className="form-row">
              <label className="form-field">
                Market
                <select value={state.marketType} onChange={(event) => update('marketType', event.target.value as FormState['marketType'])}>
                  <option value="spot">Spot</option>
                  <option value="perpetual">Perpetual</option>
                </select>
              </label>
              <label className="form-field">
                Status
                <select value={state.status} onChange={(event) => update('status', event.target.value as FormState['status'])}>
                  <option value="idea">Idea</option>
                  <option value="planned">Planned</option>
                  <option value="entered">Entered</option>
                </select>
              </label>
            </div>
            <label className="form-field">
              Timeframe
              <select value={state.timeframe} onChange={(event) => update('timeframe', event.target.value as FormState['timeframe'])}>
                <option value="scalp">Scalp</option>
                <option value="intraday">Intraday</option>
                <option value="swing">Swing</option>
              </select>
            </label>
            {state.status === 'entered' && (
              <div className="form-row">
                <label className="form-field">
                  Actual entry price
                  <input value={state.actualEntryPrice} onChange={(event) => update('actualEntryPrice', event.target.value)} placeholder="e.g. 95250" />
                </label>
                <label className="form-field">
                  Opened at
                  <input
                    type="datetime-local"
                    value={state.openedAt}
                    onChange={(event) => update('openedAt', event.target.value ? new Date(event.target.value).toISOString() : '')}
                  />
                </label>
              </div>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <div className="form-field">
              <span>Entry type</span>
              <div className="direction-toggle">
                <button type="button" className={state.entryMode === 'price' ? 'active' : ''} onClick={() => update('entryMode', 'price')}>
                  Single price
                </button>
                <button type="button" className={state.entryMode === 'zone' ? 'active' : ''} onClick={() => update('entryMode', 'zone')}>
                  Entry zone
                </button>
              </div>
            </div>
            {state.entryMode === 'price' ? (
              <label className="form-field">
                Entry price
                <input value={state.entryPrice} onChange={(event) => update('entryPrice', event.target.value)} placeholder="e.g. 95250" />
              </label>
            ) : (
              <div className="form-row">
                <label className="form-field">
                  Zone low
                  <input value={state.entryMin} onChange={(event) => update('entryMin', event.target.value)} placeholder="e.g. 95000" />
                </label>
                <label className="form-field">
                  Zone high
                  <input value={state.entryMax} onChange={(event) => update('entryMax', event.target.value)} placeholder="e.g. 95500" />
                </label>
              </div>
            )}
            <label className="form-field">
              Stop
              <input value={state.stopPrice} onChange={(event) => update('stopPrice', event.target.value)} placeholder="e.g. 94000" />
            </label>
            <div className="form-field">
              <span>Targets (up to 3)</span>
              <div className="targets-list">
                {state.targets.map((target, index) => (
                  <div className="form-row" key={index}>
                    <input value={target} onChange={(event) => updateTarget(index, event.target.value)} placeholder={`Target ${index + 1}`} />
                    {state.targets.length > 1 && (
                      <button type="button" className="remove-target" onClick={() => removeTarget(index)}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {state.targets.length < 3 && (
                  <button type="button" className="add-target" onClick={addTarget}>
                    + Add target
                  </button>
                )}
              </div>
            </div>
            <LevelPreview state={state} />
          </>
        )}

        {step === 2 && (
          <>
            <p className="optional-note">
              These fields are optional but sharpen the evaluation: leverage and liquidation price let the engine
              check whether liquidation risk sits before your structural invalidation; notional and collateral
              help size the position; thesis gives future-you context for why the trade made sense.
            </p>
            <div className="form-row">
              <label className="form-field">
                Leverage (perpetual only)
                <input
                  value={state.leverage}
                  onChange={(event) => update('leverage', event.target.value)}
                  placeholder="e.g. 3"
                  disabled={state.marketType === 'spot'}
                />
              </label>
              <label className="form-field">
                Margin mode
                <select value={state.marginMode} onChange={(event) => update('marginMode', event.target.value as FormState['marginMode'])} disabled={state.marketType === 'spot'}>
                  <option value="">—</option>
                  <option value="isolated">Isolated</option>
                  <option value="cross">Cross</option>
                </select>
              </label>
            </div>
            <div className="form-row">
              <label className="form-field">
                Position notional (USD)
                <input value={state.positionNotional} onChange={(event) => update('positionNotional', event.target.value)} placeholder="e.g. 5000" />
              </label>
              <label className="form-field">
                Collateral (USD)
                <input value={state.collateral} onChange={(event) => update('collateral', event.target.value)} placeholder="e.g. 1500" />
              </label>
            </div>
            <label className="form-field">
              Liquidation price
              <input
                value={state.liquidationPrice}
                onChange={(event) => update('liquidationPrice', event.target.value)}
                placeholder="e.g. 92000"
                disabled={state.marketType === 'spot'}
              />
            </label>
            <label className="form-field">
              Thesis
              <textarea value={state.thesis} onChange={(event) => update('thesis', event.target.value)} placeholder="Why does this trade make sense right now?" />
            </label>
          </>
        )}

        {errors.length > 0 && (
          <ul className="form-errors">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}

        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn-primary" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))} disabled={!canAdvance}>
              Continue
            </button>
          ) : (
            <button type="button" className="btn-primary" onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Creating…' : 'Create trade'}
            </button>
          )}
        </div>
      </Card>
      <Badge tone="neutral">Analytical tool only · No trade execution · Not financial advice.</Badge>
    </div>
  );
}
