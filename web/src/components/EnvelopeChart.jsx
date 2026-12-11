import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { money, plainPct } from '../lib/format.js';

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The "rule envelope": an equity curve travelling between the loss floor and the profit target.
export default function EnvelopeChart({ program, size = 10000 }) {
  const phase = program?.rules?.phases?.[0] || { profit_target: 10, daily_loss: 4, max_loss: 6 };
  const S = size;
  const T = S * (1 + phase.profit_target / 100);
  const D = S * (1 - phase.daily_loss / 100);
  const M = S * (1 - phase.max_loss / 100);

  const boxRef = useRef(null);
  const [W, setW] = useState(640);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(340, Math.min(720, Math.round(e.contentRect.width)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = Math.round(W * (W < 420 ? 0.9 : 0.66)), padL = 8, padR = 8, padT = 34, padB = 26;
  const lo = M - (T - M) * 0.1;
  const hi = T + (T - M) * 0.12;
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const plotW = W - padL - padR - 20;

  const points = useMemo(() => {
    const r = rng(7);
    const N = 64;
    const pts = [];
    let walk = 0;
    const noise = [];
    for (let i = 0; i <= N; i++) { walk += (r() - 0.5) * 2; noise.push(walk); }
    // brownian bridge: pin noise to 0 at both ends
    const end = noise[N];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const bridge = noise[i] - t * end;
      const drift = S + (T - S) * Math.pow(t, 1.6);
      const dip = -Math.sin(Math.min(1, t / 0.45) * Math.PI) * (S - D) * 0.55 * (t < 0.45 ? 1 : 0);
      let v = drift + dip + bridge * (T - S) * 0.045 * Math.sin(Math.PI * t);
      v = Math.max(v, D + (S - D) * 0.25);
      if (i === N) v = T;
      pts.push([padL + (i / N) * plotW, y(v)]);
    }
    return pts;
  }, [S, T, D, W]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const pathRef = useRef(null);
  const [len, setLen] = useState(2000);
  useLayoutEffect(() => {
    if (pathRef.current) setLen(Math.ceil(pathRef.current.getTotalLength()));
  }, [d]);
  const last = points[points.length - 1];

  const Line = ({ v, color, dash, label, value, above = true }) => (
    <g>
      <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={color} strokeWidth="1" strokeDasharray={dash} />
      <text x={W - padR} y={y(v) + (above ? -8 : 17)} textAnchor="end" fill={color} fontSize="12.5" fontWeight="500" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {label} <tspan fill="#EEF1EC" fontWeight="500">{value}</tspan>
      </text>
    </g>
  );

  return (
    <figure className="envelope" style={{ margin: 0 }} aria-label={`Example ${program?.name || 'challenge'}: start at ${money(S, 0)}, reach ${money(T, 0)} without dropping below ${money(M, 0)}`}>
      <div className="envelope-head">
        <span><b>{program?.name || '1-Step Challenge'}</b> <span className="muted">on a {money(S, 0)} account</span></span>
        <span className="muted">Example run</span>
      </div>
      <div ref={boxRef}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
        <rect x={padL} y={y(T)} width={W - padL - padR} height={y(M) - y(T)} fill="rgba(31,107,71,0.10)" />
        <Line v={T} color="#7CC9A0" label={`Profit target +${plainPct(phase.profit_target)}`} value={money(T, 0)} />
        <Line v={S} color="#5F6B64" dash="2 5" label="Start" value={money(S, 0)} above={false} />
        {phase.daily_loss > 0 && <Line v={D} color="#C98A84" dash="5 5" label={`Daily loss limit −${plainPct(phase.daily_loss)}`} value={money(D, 0)} />}
        <Line v={M} color="#E8776F" label={`Max loss −${plainPct(phase.max_loss)}`} value={money(M, 0)} above={false} />
        <path ref={pathRef} d={d} className="env-path" style={{ '--len': len }} />
        <circle className="env-dot" cx={last[0]} cy={last[1]} r="6" fill="#7CC9A0" stroke="#0A0E0B" strokeWidth="3" />
        <g className="env-pass">
          <rect x={last[0] - 74} y={last[1] + 14} width="74" height="26" rx="13" fill="#1F6B47" />
          <text x={last[0] - 37} y={last[1] + 32} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="#EEF1EC">Passed</text>
        </g>
      </svg>
      </div>
    </figure>
  );
}
