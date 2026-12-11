import { useEffect, useRef, useState } from 'react';
import { createChart, CandlestickSeries, AreaSeries, HistogramSeries, ColorType, LineStyle } from 'lightweight-charts';
import { get } from '../lib/api.js';
import { priceDecimals, qty as fmtQty } from '../lib/format.js';

const THEME = {
  layout: { background: { type: ColorType.Solid, color: '#0B1036' }, textColor: '#9AA3D9', fontFamily: "'Archivo Variable', Archivo, system-ui, sans-serif" },
  grid: { vertLines: { color: '#151d52' }, horzLines: { color: '#151d52' } },
  rightPriceScale: { borderColor: '#252F72' },
  timeScale: { borderColor: '#252F72', timeVisible: true, secondsVisible: false },
  crosshair: { horzLine: { color: '#6C75B5', labelBackgroundColor: '#22308F' }, vertLine: { color: '#6C75B5', labelBackgroundColor: '#22308F' } },
  autoSize: true,
};
const SECS = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

export function CandleChart({ symbol, interval, live, positions = [], orders = [] }) {
  const el = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const lastRef = useRef(null);
  const linesRef = useRef([]);
  const [msg, setMsg] = useState('Loading chart…');

  useEffect(() => {
    const chart = createChart(el.current, THEME);
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#2FD6A3', downColor: '#FF5E6C', borderVisible: false, wickUpColor: '#2FD6A3', wickDownColor: '#FF5E6C',
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => { chart.remove(); chartRef.current = null; seriesRef.current = null; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMsg('Loading chart…');
    lastRef.current = null;
    get(`/public/market/klines?symbol=${symbol}&interval=${interval}&limit=400`)
      .then(({ candles }) => {
        if (cancelled || !seriesRef.current) return;
        const d = priceDecimals(candles[candles.length - 1]?.close);
        seriesRef.current.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: 1 / 10 ** d } });
        seriesRef.current.setData(candles);
        lastRef.current = candles[candles.length - 1] ? { ...candles[candles.length - 1] } : null;
        chartRef.current.timeScale().scrollToRealTime();
        setMsg('');
      })
      .catch((e) => !cancelled && setMsg(e.message));
    return () => { cancelled = true; };
  }, [symbol, interval]);

  // stream the last candle from live prices
  useEffect(() => {
    if (!live || !seriesRef.current || !lastRef.current) return;
    const step = SECS[interval] || 60;
    const now = Math.floor(Date.now() / 1000);
    const bucket = now - (now % step);
    const px = live.last;
    if (!px) return;
    let c = lastRef.current;
    if (bucket > c.time) c = { time: bucket, open: c.close, high: Math.max(c.close, px), low: Math.min(c.close, px), close: px };
    else c = { ...c, high: Math.max(c.high, px), low: Math.min(c.low, px), close: px };
    lastRef.current = c;
    try { seriesRef.current.update(c); } catch { /* out-of-order update after symbol switch */ }
  }, [live, interval]);

  // entry / SL / TP / limit lines
  useEffect(() => {
    const s = seriesRef.current;
    if (!s) return;
    linesRef.current.forEach((l) => s.removePriceLine(l));
    linesRef.current = [];
    for (const p of positions.filter((x) => x.symbol === symbol)) {
      const col = p.side === 'long' ? '#2FD6A3' : '#FF5E6C';
      linesRef.current.push(s.createPriceLine({ price: Number(p.entry_price), color: col, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: `${p.side === 'long' ? 'Long' : 'Short'} ${fmtQty(p.qty)}` }));
      if (p.sl) linesRef.current.push(s.createPriceLine({ price: Number(p.sl), color: '#FF5E6C', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'SL' }));
      if (p.tp) linesRef.current.push(s.createPriceLine({ price: Number(p.tp), color: '#2FD6A3', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'TP' }));
    }
    for (const o of orders.filter((x) => x.symbol === symbol)) {
      linesRef.current.push(s.createPriceLine({ price: Number(o.price), color: '#FFC23D', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: `Limit ${o.side === 'long' ? 'buy' : 'sell'}` }));
    }
  }, [positions, orders, symbol]);

  return (
    <div className="chart-box">
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      {msg && <div className="chart-msg">{msg}</div>}
    </div>
  );
}

// Balance curve built from closed trades
export function BalanceChart({ points, height = 260 }) {
  const el = useRef(null);
  useEffect(() => {
    const chart = createChart(el.current, { ...THEME, timeScale: { ...THEME.timeScale, secondsVisible: false } });
    const series = chart.addSeries(AreaSeries, {
      lineColor: '#EEF0FF', lineWidth: 2, topColor: 'rgba(141,151,230,0.35)', bottomColor: 'rgba(141,151,230,0.02)',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });
    series.setData(points);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points]);
  return <div ref={el} style={{ height, position: 'relative' }} />;
}

export function DailyPnlChart({ days, height = 200 }) {
  const el = useRef(null);
  useEffect(() => {
    const chart = createChart(el.current, { ...THEME, timeScale: { ...THEME.timeScale, timeVisible: false } });
    const series = chart.addSeries(HistogramSeries, { priceFormat: { type: 'price', precision: 2, minMove: 0.01 } });
    series.setData(days.map((d) => ({ time: d.day, value: d.pnl, color: d.pnl >= 0 ? '#2FD6A3' : '#FF5E6C' })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [days]);
  return <div ref={el} style={{ height, position: 'relative' }} />;
}
