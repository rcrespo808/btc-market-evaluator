'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { ChartLevels } from '../lib/evaluation';
import { DATA_REFRESH_EVENT } from '../lib/data-refresh';

const timeframes = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
type Timeframe = (typeof timeframes)[number];

type CandlePoint = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type UserTradeLevels = {
  entryLow: number | null;
  entryHigh: number | null;
  stop: number | null;
  invalidation: number | null;
  liquidation: number | null;
  targets: number[];
};

export type OverlayToggleKey = 'proposal' | 'user' | 'liquidations' | 'structure';

function apiBase() {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

async function fetchCandles(interval: Timeframe): Promise<CandlePoint[]> {
  const limit = interval === '1m' ? 500 : interval === '5m' || interval === '15m' ? 400 : 300;
  const response = await fetch(
    `${apiBase()}/api/v1/market/candles?interval=${interval}&limit=${limit}&marketType=spot`,
    { cache: 'no-store' },
  );
  if (!response.ok) throw new Error(`candles HTTP ${response.status}`);
  const json = (await response.json()) as {
    data: Array<{
      openTime: string;
      open: string | number;
      high: string | number;
      low: string | number;
      close: string | number;
      baseVolume?: string | number;
    }>;
  };
  return (json.data ?? [])
    .map((row) => {
      const open = Number(row.open);
      const high = Number(row.high);
      const low = Number(row.low);
      const close = Number(row.close);
      const volume = Number(row.baseVolume ?? 0);
      const time = Math.floor(new Date(row.openTime).getTime() / 1000) as UTCTimestamp;
      if (![open, high, low, close, time].every(Number.isFinite)) return null;
      return { time, open, high, low, close, volume };
    })
    .filter((row): row is CandlePoint => row != null)
    .sort((a, b) => Number(a.time) - Number(b.time));
}

async function fetchLiquidations(interval: Timeframe): Promise<Array<{ time: UTCTimestamp; price: number; side: string }>> {
  try {
    const mapped = interval === '1m' || interval === '5m' ? interval : '5m';
    const response = await fetch(`${apiBase()}/api/v1/market/liquidations?interval=${mapped}&limit=50`, {
      cache: 'no-store',
    });
    if (!response.ok) return [];
    const json = (await response.json()) as {
      data: { recentEvents: Array<{ eventTime: string; price: string | number; side: string }> };
    };
    return (json.data.recentEvents ?? [])
      .map((event) => ({
        time: Math.floor(new Date(event.eventTime).getTime() / 1000) as UTCTimestamp,
        price: Number(event.price),
        side: event.side,
      }))
      .filter((row) => Number.isFinite(row.price));
  } catch {
    return [];
  }
}

async function fetchStructureLevels(): Promise<Array<{ price: number; levelType: string }>> {
  try {
    const response = await fetch(`${apiBase()}/api/v1/market/levels?limit=10`, { cache: 'no-store' });
    if (!response.ok) return [];
    const json = (await response.json()) as { data: { items: Array<{ price: string | number; levelType: string }> } };
    return (json.data.items ?? [])
      .map((item) => ({ price: Number(item.price), levelType: item.levelType }))
      .filter((row) => Number.isFinite(row.price));
  } catch {
    return [];
  }
}

function sma(values: CandlePoint[], period: number) {
  return values
    .map((candle, index) => {
      if (index + 1 < period) return null;
      const slice = values.slice(index + 1 - period, index + 1);
      const mean = slice.reduce((sum, item) => sum + item.close, 0) / period;
      return { time: candle.time, value: mean };
    })
    .filter((row): row is { time: UTCTimestamp; value: number } => row != null);
}

function levelSeries(
  chart: IChartApi,
  times: UTCTimestamp[],
  value: number | null,
  color: string,
  title: string,
  lineStyle: 0 | 1 | 2 | 3 | 4 = 2,
): ISeriesApi<'Line'> | null {
  if (value == null || !Number.isFinite(value) || times.length < 2) return null;
  const series = chart.addSeries(LineSeries, {
    color,
    lineWidth: 1,
    lineStyle,
    lastValueVisible: true,
    title,
    priceLineVisible: false,
  });
  series.setData([
    { time: times[0]!, value },
    { time: times[times.length - 1]!, value },
  ]);
  return series;
}

const TOGGLE_LABELS: Record<OverlayToggleKey, string> = {
  proposal: 'System proposal',
  user: 'Your trade levels',
  liquidations: 'Liquidations',
  structure: 'Structure levels',
};

export function MarketChart({
  levels,
  userLevels,
  defaultToggles,
}: {
  levels?: ChartLevels;
  userLevels?: UserTradeLevels;
  defaultToggles?: Partial<Record<OverlayToggleKey, boolean>>;
}) {
  const chartElement = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [status, setStatus] = useState('Loading live candles…');
  const availableToggles = useMemo<OverlayToggleKey[]>(() => {
    const keys: OverlayToggleKey[] = ['proposal'];
    if (userLevels) keys.push('user');
    keys.push('liquidations', 'structure');
    return keys;
  }, [userLevels]);
  const [toggles, setToggles] = useState<Record<OverlayToggleKey, boolean>>(() => ({
    proposal: defaultToggles?.proposal ?? true,
    user: defaultToggles?.user ?? true,
    liquidations: defaultToggles?.liquidations ?? false,
    structure: defaultToggles?.structure ?? false,
  }));

  useEffect(() => {
    if (!chartElement.current) return;
    let cancelled = false;
    const chart = createChart(chartElement.current, {
      autoSize: true,
      height: 370,
      layout: {
        background: { type: ColorType.Solid, color: '#101923' },
        textColor: '#9caeba',
        fontFamily: 'IBM Plex Mono',
      },
      grid: { vertLines: { color: '#1d2b38' }, horzLines: { color: '#1d2b38' } },
      rightPriceScale: { borderColor: '#263746' },
      timeScale: { borderColor: '#263746', timeVisible: true },
    });
    chartRef.current = chart;
    const price = chart.addSeries(CandlestickSeries, {
      upColor: '#70c6a7',
      downColor: '#df8e91',
      borderVisible: false,
      wickUpColor: '#70c6a7',
      wickDownColor: '#df8e91',
    });
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
      color: '#547889',
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
    const ma = chart.addSeries(LineSeries, { color: '#82b5cf', lineWidth: 1 });
    const overlays: Array<ISeriesApi<'Line'> | ISeriesApi<'Histogram'>> = [];
    let liquidationMarkerSeries: ISeriesApi<'Line'> | null = null;

    const load = async () => {
      try {
        setStatus(`Loading ${timeframe}…`);
        const candles = await fetchCandles(timeframe);
        if (cancelled) return;
        if (candles.length === 0) {
          setStatus('No candle data yet');
          return;
        }
        price.setData(candles);
        volume.setData(
          candles.map(({ time, volume: value, close, open }) => ({
            time,
            value,
            color: close >= open ? '#477e6b88' : '#9e565c88',
          })),
        );
        ma.setData(sma(candles, 20));

        while (overlays.length) {
          const series = overlays.pop();
          if (series) chart.removeSeries(series as ISeriesApi<'Line'>);
        }
        if (liquidationMarkerSeries) {
          chart.removeSeries(liquidationMarkerSeries);
          liquidationMarkerSeries = null;
        }

        const times = candles.map((c) => c.time);

        if (toggles.proposal) {
          const entry = levels?.entryLow ?? levels?.entryHigh ?? null;
          const entrySeries = levelSeries(chart, times, entry, '#d9b46f', 'Proposal entry');
          if (entrySeries) overlays.push(entrySeries);
          const inv = levelSeries(chart, times, levels?.invalidation ?? null, '#df8e91', 'Proposal invalidation');
          if (inv) overlays.push(inv);
          const targetColors = ['#70c6a7', '#82b5cf', '#9ad7c0'];
          for (const [index, target] of (levels?.targets ?? []).entries()) {
            const series = levelSeries(chart, times, target, targetColors[index] ?? '#70c6a7', `Proposal T${index + 1}`);
            if (series) overlays.push(series);
          }
        }

        if (toggles.user && userLevels) {
          const entry = userLevels.entryLow ?? userLevels.entryHigh ?? null;
          const entrySeries = levelSeries(chart, times, entry, '#f2c879', 'Your entry', 0);
          if (entrySeries) overlays.push(entrySeries);
          const stopSeries = levelSeries(chart, times, userLevels.stop, '#e88b8b', 'Your stop', 0);
          if (stopSeries) overlays.push(stopSeries);
          const invSeries = levelSeries(chart, times, userLevels.invalidation, '#c96a6a', 'Invalidation', 1);
          if (invSeries) overlays.push(invSeries);
          const liqSeries = levelSeries(chart, times, userLevels.liquidation, '#ff5a5a', 'Liquidation', 3);
          if (liqSeries) overlays.push(liqSeries);
          const targetColors = ['#8fe3c2', '#a7d8f0', '#c9f0dc'];
          for (const [index, target] of userLevels.targets.entries()) {
            const series = levelSeries(chart, times, target, targetColors[index] ?? '#8fe3c2', `Your T${index + 1}`, 0);
            if (series) overlays.push(series);
          }
        }

        if (toggles.structure) {
          const structureLevels = await fetchStructureLevels();
          for (const level of structureLevels) {
            const color = level.levelType === 'support' ? '#5fa88f66' : '#c9787c66';
            const series = levelSeries(chart, times, level.price, color, level.levelType, 3);
            if (series) overlays.push(series);
          }
        }

        if (toggles.liquidations) {
          const liquidations = await fetchLiquidations(timeframe);
          if (liquidations.length > 0 && !cancelled) {
            liquidationMarkerSeries = chart.addSeries(LineSeries, {
              color: 'transparent',
              lineVisible: false,
              lastValueVisible: false,
              priceLineVisible: false,
            });
            createSeriesMarkers(
              liquidationMarkerSeries,
              liquidations.map((event) => ({
                time: event.time,
                position: event.side === 'sell' ? 'aboveBar' : 'belowBar',
                color: event.side === 'sell' ? '#df8e91' : '#70c6a7',
                shape: event.side === 'sell' ? 'arrowDown' : 'arrowUp',
                size: 0.6,
              })),
            );
          }
        }

        chart.timeScale().fitContent();
        const last = candles[candles.length - 1]!;
        setStatus(
          `Live · last close $${last.close.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
        );
      } catch (error) {
        if (!cancelled) {
          setStatus(error instanceof Error ? error.message : 'Failed to load candles');
        }
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    const onManualRefresh = () => void load();
    window.addEventListener(DATA_REFRESH_EVENT, onManualRefresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(DATA_REFRESH_EVENT, onManualRefresh);
      chart.remove();
      chartRef.current = null;
    };
  }, [
    timeframe,
    levels?.entryLow,
    levels?.entryHigh,
    levels?.invalidation,
    levels?.targets?.join(','),
    userLevels?.entryLow,
    userLevels?.entryHigh,
    userLevels?.stop,
    userLevels?.invalidation,
    userLevels?.liquidation,
    userLevels?.targets?.join(','),
    toggles.proposal,
    toggles.user,
    toggles.structure,
    toggles.liquidations,
  ]);

  return (
    <div>
      <div className="timeframe-tabs" role="group" aria-label="Chart timeframe">
        {timeframes.map((item) => (
          <button
            type="button"
            aria-pressed={timeframe === item}
            className={timeframe === item ? 'active' : ''}
            key={item}
            onClick={() => setTimeframe(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="overlay-toggles" role="group" aria-label="Chart overlays">
        {availableToggles.map((key) => (
          <label key={key} className="overlay-toggle">
            <input
              type="checkbox"
              checked={toggles[key]}
              onChange={(event) => setToggles((prev) => ({ ...prev, [key]: event.target.checked }))}
            />
            {TOGGLE_LABELS[key]}
          </label>
        ))}
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-candle" />
          Candles
        </span>
        <span>
          <i className="legend-ma" />
          MA20
        </span>
        <span>
          <i className="legend-vwap" />
          Entry
        </span>
        <span>
          <i className="legend-volume" style={{ background: '#df8e91' }} />
          Invalidation
        </span>
        <span aria-live="polite">{status}</span>
      </div>
      <div
        ref={chartElement}
        aria-label={`${timeframe} BTCUSDT market chart`}
        className="market-chart"
      />
    </div>
  );
}
