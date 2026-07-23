'use client';

import { useEffect, useRef, useState } from 'react';
import { CandlestickSeries, ColorType, HistogramSeries, LineSeries, createChart } from 'lightweight-charts';

const timeframes = ['1m', '5m', '15m', '1h', '4h', '1d'];
const candles = Array.from({ length: 72 }, (_, index) => {
  const base = 117900 + index * 7 + Math.sin(index * .48) * 420;
  const open = base + Math.cos(index) * 90;
  const close = base + Math.sin(index * 1.4) * 115;
  return { time: (1_721_700_000 + index * 900) as never, open, high: Math.max(open, close) + 140, low: Math.min(open, close) - 140, close, volume: 22 + Math.abs(Math.sin(index)) * 100 };
});

export function MarketChart() {
  const chartElement = useRef<HTMLDivElement>(null);
  const [timeframe, setTimeframe] = useState('15m');

  useEffect(() => {
    if (!chartElement.current) return;
    const chart = createChart(chartElement.current, { autoSize: true, height: 370, layout: { background: { type: ColorType.Solid, color: '#101923' }, textColor: '#9caeba', fontFamily: 'IBM Plex Mono' }, grid: { vertLines: { color: '#1d2b38' }, horzLines: { color: '#1d2b38' } }, rightPriceScale: { borderColor: '#263746' }, timeScale: { borderColor: '#263746', timeVisible: true } });
    const price = chart.addSeries(CandlestickSeries, { upColor: '#70c6a7', downColor: '#df8e91', borderVisible: false, wickUpColor: '#70c6a7', wickDownColor: '#df8e91' });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: '', color: '#547889' });
    volume.priceScale().applyOptions({ scaleMargins: { top: .78, bottom: 0 } });
    const vwap = chart.addSeries(LineSeries, { color: '#d9b46f', lineWidth: 1, lineStyle: 2 });
    const ma = chart.addSeries(LineSeries, { color: '#82b5cf', lineWidth: 1 });
    price.setData(candles);
    volume.setData(candles.map(({ time, volume: value, close, open }) => ({ time, value, color: close >= open ? '#477e6b88' : '#9e565c88' })));
    vwap.setData(candles.map((c, i) => ({ time: c.time, value: 118100 + i * 8 + Math.sin(i * .28) * 180 })));
    ma.setData(candles.map((c, i) => ({ time: c.time, value: 117950 + i * 8 + Math.sin(i * .17) * 90 })));
    price.createPriceLine({ price: 119100, color: '#70c6a7', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'Trigger' });
    price.createPriceLine({ price: 117840, color: '#df8e91', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'Invalidation' });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [timeframe]);

  return <div>
    <div className="timeframe-tabs" role="group" aria-label="Chart timeframe">
      {timeframes.map((item) => <button type="button" aria-pressed={timeframe === item} className={timeframe === item ? 'active' : ''} key={item} onClick={() => setTimeframe(item)}>{item}</button>)}
    </div>
    <div className="chart-legend"><span><i className="legend-candle" />Candles</span><span><i className="legend-vwap" />VWAP</span><span><i className="legend-ma" />Moving average</span><span><i className="legend-volume" />Volume</span></div>
    <div ref={chartElement} aria-label={`${timeframe} BTCUSDT market chart`} className="market-chart" />
  </div>;
}
