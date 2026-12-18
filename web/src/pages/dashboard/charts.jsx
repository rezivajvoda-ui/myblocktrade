// Small chart kit for the managers' dashboard: thin marks, recessive axes, hover + keyboard readouts.
import { useEffect, useRef, useState } from 'react';

export const C = {
  data: '#4FB386',                                   // single-series green (validated on the card surface)
  cat: ['#338ced', '#e76624', '#00a888'],            // categorical slots 1–3 (validated all-pairs, dark)
  other: '#5b6862',
  good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d',
};

export const compactMoney = (n) => {
  const v = Number(n) || 0, a = Math.abs(v);
  if (a >= 1e6) return `${v < 0 ? '−' : ''}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e4) return `${v < 0 ? '−' : ''}$${Math.round(a / 1e3)}K`;
  if (a >= 1e3) return `${v < 0 ? '−' : ''}$${(a / 1e3).toFixed(1)}K`;
  return `${v < 0 ? '−' : ''}$${Math.round(a)}`;
};

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const niceMax = (v) => {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
};

// columns over time, one series, with an average reference line
export function ColumnChart({ data, height = 230, format = compactMoney, tip, avgLabel = 'Average' }) {
  const [ref, w] = useWidth();
  const [active, setActive] = useState(null);
  const left = 46, right = 64, top = 12, bottom = 26;
  const pw = Math.max(0, w - left - right), ph = height - top - bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const y = (v) => top + ph - (v / max) * ph;
  const band = data.length ? pw / data.length : 0;
  const bw = Math.max(2, Math.min(24, band - 2));
  const step = Math.max(1, Math.ceil(44 / Math.max(band, 1)));
  const avg = data.length ? data.reduce((s, d) => s + d.value, 0) / data.length : 0;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const col = (d, i) => {
    const x = left + i * band + (band - bw) / 2, yt = y(d.value), h = top + ph - yt;
    if (h <= 0) return null;
    const r = Math.min(4, h, bw / 2);
    return `M${x} ${top + ph}V${yt + r}Q${x} ${yt} ${x + r} ${yt}H${x + bw - r}Q${x + bw} ${yt} ${x + bw} ${yt + r}V${top + ph}Z`;
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setActive((a) => Math.max(0, (a ?? data.length) - 1)); }
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive((a) => Math.min(data.length - 1, (a ?? -1) + 1)); }
  };
  const a = active != null ? data[active] : null;
  return (
    <div className="ch" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} tabIndex={0} role="img" aria-label="Column chart; use the left and right arrow keys to read each value"
          onKeyDown={onKey} onFocus={() => setActive((x) => x ?? data.length - 1)} onBlur={() => setActive(null)} onMouseLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <path d={`M${left} ${y(t)}H${left + pw}`} className="ch-grid" />
              <text x={left - 8} y={y(t) + 4} textAnchor="end" className="ch-tick">{format(t)}</text>
            </g>
          ))}
          {data.map((d, i) => (data.length - 1 - i) % step === 0 && (
            <text key={d.key} x={left + i * band + band / 2} y={height - 6} textAnchor="middle" className="ch-tick">{d.label}</text>
          ))}
          {data.map((d, i) => { const p = col(d, i); return p && <path key={d.key} d={p} fill={C.data} opacity={active == null || active === i ? 1 : 0.45} />; })}
          {avg > 0 && (
            <g>
              <path d={`M${left} ${y(avg)}H${left + pw}`} className="ch-ref" />
              <text x={left + pw + 6} y={y(avg) - 3} className="ch-ref-label">{avgLabel}</text>
              <text x={left + pw + 6} y={y(avg) + 11} className="ch-ref-label strong">{format(avg)}</text>
            </g>
          )}
          {data.map((d, i) => (
            <rect key={d.key} x={left + i * band} y={top} width={band} height={ph} fill="transparent" onMouseMove={() => setActive(i)} />
          ))}
        </svg>
      )}
      {a && (
        <div className="ch-tip" style={{ left: Math.min(Math.max(left + active * band + band / 2, 70), w - 70), top: Math.max(0, y(a.value) - 58) }} role="status">
          <b>{tip ? tip(a).value : format(a.value)}</b>
          <span>{tip ? tip(a).label : a.label}</span>
        </div>
      )}
    </div>
  );
}

// horizontal bars: label, bar, value at the tip
export function BarList({ rows, format = compactMoney, empty = 'Nothing in this period' }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length || max <= 0) return <p className="dash-empty">{empty}</p>;
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div className="barlist-row" key={r.label} title={`${r.label}: ${format(r.value)}${r.sub ? ` · ${r.sub}` : ''}`}>
          <span className="barlist-label">{r.label}{r.sub && <small>{r.sub}</small>}</span>
          <span className="barlist-track"><i style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: r.color || C.data }} /></span>
          <span className="barlist-value">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

// one whole split into parts: tall segmented bar + legend
export function SegmentBar({ parts, format = compactMoney, empty = 'Nothing in this period', label }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const [hover, setHover] = useState(null);
  if (total <= 0) return <p className="dash-empty">{empty}</p>;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="sbar">
      <div className="sbar-bar" role="img" aria-label={`${label || 'Share'}: ${shown.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')}`}>
        {shown.map((p, i) => {
          const share = p.value / total;
          return (
            <span key={p.label} style={{ flexGrow: share, background: p.color }} tabIndex={0}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
              {share >= 0.12 && <em style={{ color: p.ink || '#04100a' }}>{Math.round(share * 100)}%</em>}
            </span>
          );
        })}
      </div>
      <div className="sbar-legend">
        {shown.map((p, i) => (
          <span key={p.label} className={hover === i ? 'on' : ''}><i style={{ background: p.color }} />{p.label}<b>{format(p.value)}</b></span>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({ values, width = 120, height = 32 }) {
  if (!values.length) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * (width - 4) + 2, height - 3 - (v / max) * (height - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} className="spark" aria-hidden="true">
      <path d={d} fill="none" stroke="#6f7f77" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill={C.data} stroke="#0b120e" strokeWidth="2" />
    </svg>
  );
}

// how much room is left before a loss floor: fill shows severity, words say it too
export function RoomMeter({ room }) {
  const pctLeft = Math.round(room * 100);
  const sev = room < 0.1 ? ['critical', C.critical] : room < 0.2 ? ['serious', C.serious] : ['warning', C.warning];
  return (
    <span className={`meter meter-${sev[0]}`}>
      <span className="meter-track"><i style={{ width: `${Math.max(3, pctLeft)}%`, background: sev[1] }} /></span>
      <span className="meter-text">{pctLeft}% left</span>
    </span>
  );
}
