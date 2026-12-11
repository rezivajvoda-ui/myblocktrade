// Illustrations for the home page sections: glass blocks, coins and glow, in the hero's colours.
import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { LogoMark } from './ui.jsx';

let seq = 0;
export const useUid = () => useState(() => `art${++seq}`)[0];

export function useReducedMotion() {
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

// adds "is-in" once the element scrolls into view, so drawings can draw themselves
export function useInView() {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return undefined;
    if (!('IntersectionObserver' in window)) { setInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setInView(true); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return [ref, inView];
}

const MINT = '#A8E6C4', FERN = '#7CC9A0', FOREST = '#1F6B47', IVORY = '#EEF1EC', ROSE = '#E8776F', GOLD = '#D2B06C';

function Defs({ u }) {
  return (
    <defs>
      <linearGradient id={`${u}gf`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={FERN} stopOpacity=".2" />
        <stop offset="1" stopColor={FERN} stopOpacity=".03" />
      </linearGradient>
      <linearGradient id={`${u}gs`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={MINT} stopOpacity=".85" />
        <stop offset="1" stopColor={FERN} stopOpacity=".14" />
      </linearGradient>
      <radialGradient id={`${u}coin`} cx=".35" cy=".3" r=".85">
        <stop offset="0" stopColor={MINT} />
        <stop offset=".45" stopColor="#3F9A6E" />
        <stop offset="1" stopColor="#0F3020" />
      </radialGradient>
      <radialGradient id={`${u}halo`}>
        <stop offset="0" stopColor={FERN} stopOpacity=".5" />
        <stop offset="1" stopColor={FERN} stopOpacity="0" />
      </radialGradient>
      <filter id={`${u}blur`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" /></filter>
    </defs>
  );
}

const SYM = {
  btc: 'M37 26V74M37 26H50a10.5 10.5 0 0 1 0 21H37M37 47H52a13.5 13.5 0 0 1 0 27H37M42 18V26M50 18V26M42 74V82M50 74V82',
  eth: 'M31 31H69M37 50H63M31 69H69',
  usdt: 'M30 30H70M50 30V75M27 49.5C27 43.5 73 43.5 73 49.5C73 55.5 27 55.5 27 49.5',
  plus: 'M50 30V70M30 50H70',
};

function Coin({ u, cx, cy, r, sym, className, style }) {
  return (
    <g className={className} style={style}>
      <circle cx={cx} cy={cy} r={r * 1.9} fill={`url(#${u}halo)`} opacity=".55" />
      <g transform={`translate(${cx - r} ${cy - r}) scale(${r / 50})`}>
        <circle cx="50" cy="50" r="48" fill={`url(#${u}coin)`} />
        <circle cx="50" cy="50" r="47" fill="none" stroke={MINT} strokeOpacity=".85" strokeWidth="2.4" />
        <circle cx="50" cy="50" r="38" fill="none" stroke={IVORY} strokeOpacity=".22" strokeWidth="2" />
        <path d={SYM[sym]} fill="none" stroke={IVORY} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="34" cy="24" rx="16" ry="7" fill="#fff" opacity=".16" transform="rotate(-32 34 24)" />
      </g>
    </g>
  );
}

const Glass = ({ u, ...p }) => <rect fill={`url(#${u}gf)`} stroke={`url(#${u}gs)`} strokeWidth="1.4" {...p} />;

function Wallet({ u, x, y, w, h }) {
  const r = h * 0.18;
  return (
    <g>
      <rect x={x + w * 0.11} y={y - h * 0.2} width={w * 0.72} height={h * 0.36} rx={r * 0.45} fill={FERN} fillOpacity=".1" stroke={`url(#${u}gs)`} strokeWidth="1.2" />
      <Glass u={u} x={x} y={y} width={w} height={h} rx={r} />
      <path d={`M${x + r} ${y + h * 0.14}H${x + w - r}`} stroke="#fff" strokeOpacity=".1" strokeWidth="1.4" />
      <rect x={x + w * 0.74} y={y + h * 0.33} width={w * 0.34} height={h * 0.36} rx={h * 0.15} fill={FERN} fillOpacity=".14" stroke={`url(#${u}gs)`} strokeWidth="1.2" />
      <circle cx={x + w * 0.99} cy={y + h * 0.51} r={h * 0.1} fill={`url(#${u}halo)`} />
      <circle cx={x + w * 0.99} cy={y + h * 0.51} r={h * 0.055} fill={MINT} />
    </g>
  );
}

// ---------------------------------------------------------------- the two floors

const smooth = (pts) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1].toFixed(1)}`;
  }
  return d;
};

// a made-up but rule-correct month: equity (in % of the starting balance) never touches either floor
const EQ = [100, 99.4, 100.6, 99.6, 98.8, 100.4, 101.2, 100.4, 98.9, 98.0, 99.6, 101.0, 102.4, 103.2, 102.6, 103.8, 102.2, 101.0, 101.6, 102.6, 102.0, 103.6, 104.2, 103.8, 105.0];

export function FloorsArt({ daily = 4, max = 6 }) {
  const u = useUid();
  const [ref, inView] = useInView();
  const top = 106, bottom = 100 - max - 1.2;
  const y = (v) => 34 + ((top - v) / (top - bottom)) * 252;
  const pts = EQ.map((v, i) => [40 + i * 20, y(v)]);
  const line = smooth(pts);
  const area = `${line} L520 ${y(bottom)} L40 ${y(bottom)} Z`;
  const days = [0, 6, 12, 18].map((i) => EQ[i]);
  const end = pts[pts.length - 1];
  return (
    <figure className={`art-panel art-tilt ${inView ? 'is-in' : ''}`} ref={ref}>
      <svg viewBox="0 0 560 320" width="100%" role="img" aria-label={`Example: equity stays above a daily floor ${daily}% under each day's start and a fixed floor ${max}% under the starting balance`}>
        <Defs u={u} />
        <linearGradient id={`${u}area`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={FERN} stopOpacity=".28" />
          <stop offset="1" stopColor={FERN} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}rose`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={ROSE} stopOpacity=".3" />
          <stop offset="1" stopColor={ROSE} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GOLD} stopOpacity=".22" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0" />
        </linearGradient>
        {[1, 2, 3].map((i) => <path key={i} d={`M${40 + i * 120} 26V${y(bottom)}`} stroke={IVORY} strokeOpacity=".07" strokeDasharray="2 5" />)}
        {[0, 1, 2, 3].map((i) => <text key={i} x={100 + i * 120} y="312" className="art-text" textAnchor="middle">Day {i + 1}</text>)}
        <path d={`M40 ${y(100)}H520`} stroke={IVORY} strokeOpacity=".3" strokeDasharray="6 6" />
        <rect x="40" y={y(100 - max)} width="480" height={y(bottom) - y(100 - max)} fill={`url(#${u}rose)`} />
        <path d={`M40 ${y(100 - max)}H520`} stroke={ROSE} strokeWidth="2" />
        {days.map((s, i) => {
          const fy = y(s - daily), x0 = 40 + i * 120;
          return (
            <g key={i}>
              <rect x={x0} y={fy} width="120" height="18" fill={`url(#${u}gold)`} />
              <path d={`M${x0 + 2} ${fy}H${x0 + 118}`} stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
            </g>
          );
        })}
        <path d={area} fill={`url(#${u}area)`} className="art-fadein" />
        <path d={line} fill="none" stroke={FERN} strokeWidth="8" opacity=".35" filter={`url(#${u}blur)`} pathLength="1" className="art-draw" />
        <path d={line} fill="none" stroke={MINT} strokeWidth="2.6" strokeLinecap="round" pathLength="1" className="art-draw" />
        <circle cx={end[0]} cy={end[1]} r="16" fill={`url(#${u}halo)`} className="art-pulse" />
        <circle cx={end[0]} cy={end[1]} r="5" fill={MINT} className="art-fadein" />
      </svg>
      <figcaption className="art-legend">
        <span><i style={{ background: MINT }} />Your equity</span>
        <span><i style={{ background: GOLD }} />Daily loss floor ({daily}%)</span>
        <span><i style={{ background: ROSE }} />Max loss floor ({max}%)</span>
        <span><i className="dash" />Starting balance</span>
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- payouts

export function PayoutArt({ split = 80, first = 7, every = 14 }) {
  const u = useUid();
  const reduce = useReducedMotion();
  const [ref, inView] = useInView();
  const C = 2 * Math.PI * 78;
  const flow = 'M232 140C268 96 306 96 342 126';
  const nodes = [
    { x: 70, label: 'Funded', sub: 'Day 0' },
    { x: 210, label: `Day ${first}`, sub: 'First payout', coin: 'usdt' },
    { x: 350, label: `Day ${first + every}`, sub: 'Payout', coin: 'btc' },
    { x: 490, label: `Day ${first + 2 * every}`, sub: 'Payout', coin: 'eth' },
  ];
  return (
    <figure className={`art-panel ${inView ? 'is-in' : ''}`} ref={ref}>
      <svg viewBox="0 0 560 424" width="100%" role="img" aria-label={`${split}% of the profit goes to your wallet: first payout on day ${first} after funding, then every ${every} days`}>
        <Defs u={u} />
        <linearGradient id={`${u}ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={MINT} />
          <stop offset="1" stopColor={FOREST} />
        </linearGradient>
        <linearGradient id={`${u}rail`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={FOREST} stopOpacity=".2" />
          <stop offset=".5" stopColor={FERN} stopOpacity=".7" />
          <stop offset="1" stopColor={FOREST} stopOpacity=".2" />
        </linearGradient>
        <circle cx="140" cy="140" r="104" fill={`url(#${u}halo)`} opacity=".45" />
        <circle cx="140" cy="140" r="78" fill="none" stroke={FERN} strokeOpacity=".12" strokeWidth="24" />
        <circle cx="140" cy="140" r="78" fill="none" stroke={`url(#${u}ring)`} strokeWidth="24" strokeLinecap="round"
          strokeDasharray={`${(C * split) / 100 - 6} ${C}`} transform="rotate(-90 140 140)" className="art-ring" style={{ '--ring': `${C}` }} />
        <text x="140" y="150" textAnchor="middle" className="art-big">{split}%</text>
        <text x="140" y="178" textAnchor="middle" className="art-text">is yours</text>
        <path d={flow} fill="none" stroke={FERN} strokeOpacity=".55" strokeWidth="2.4" strokeDasharray="1 9" strokeLinecap="round" className="art-flow" />
        <Wallet u={u} x={352} y={92} w={150} h={100} />
        <Coin u={u} cx={418} cy={142} r={23} sym="plus" />
        {!reduce && (
          <g>
            <Coin u={u} cx={0} cy={0} r={11} sym="usdt" />
            <animateMotion dur="2.8s" repeatCount="indefinite" path={flow} keyPoints="0;1;1" keyTimes="0;.7;1" calcMode="linear" />
          </g>
        )}
        <path d="M50 330H510" stroke={`url(#${u}rail)`} strokeWidth="3" strokeLinecap="round" />
        {nodes.map((n, i) => (
          <g key={n.x}>
            {n.coin ? (
              <>
                <path d={`M${n.x} 298V320`} stroke={MINT} strokeOpacity=".5" strokeDasharray="2 4" />
                <Coin u={u} cx={n.x} cy={278} r={19} sym={n.coin} className="art-bob" style={{ animationDelay: `${-i * 0.9}s` }} />
                <circle cx={n.x} cy="330" r="16" fill={`url(#${u}halo)`} />
                <circle cx={n.x} cy="330" r="7.5" fill={FERN} stroke={MINT} />
              </>
            ) : (
              <rect x={n.x - 11} y="319" width="22" height="22" rx="6" fill={FOREST} stroke={MINT} strokeOpacity=".8" />
            )}
            <text x={n.x} y="374" textAnchor="middle" className="art-label">{n.label}</text>
            <text x={n.x} y="398" textAnchor="middle" className="art-text">{n.sub}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

// ---------------------------------------------------------------- questions

export function AskArt() {
  const u = useUid();
  const T = [180, 70], RT = [248, 110], RB = [248, 190], B = [180, 230], LB = [112, 190], LT = [112, 110], C = [180, 150];
  const P = (...p) => `M${p.map((q) => q.join(' ')).join('L')}Z`;
  const orbit = (a) => [180 + 156 * Math.cos(a), 150 + 36 * Math.sin(a)];
  const moon = orbit(2.45);
  const q = 'M160 126C160 110 171 101 183 101C196 101 205 110 205 121C205 133 194 137 188 142C184 146 183 150 183 157';
  return (
    <div className="ask-art" aria-hidden="true">
      <svg viewBox="0 0 360 300" width="100%">
        <Defs u={u} />
        <circle cx="180" cy="150" r="130" fill={`url(#${u}halo)`} opacity=".5" />
        {[[34, 60], [318, 74], [60, 236], [300, 250], [250, 30], [92, 30]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.2} fill={MINT} className="art-twinkle" style={{ animationDelay: `${-i * 0.7}s` }} />
        ))}
        <g transform="rotate(-14 180 150)">
          <path d="M24 150A156 36 0 0 1 336 150" fill="none" stroke={FERN} strokeOpacity=".45" strokeWidth="1.6" />
        </g>
        <g className="art-bob">
          <path d={P(T, RT, C, LT)} fill={FERN} fillOpacity=".28" />
          <path d={P(LT, C, B, LB)} fill={FERN} fillOpacity=".13" />
          <path d={P(C, RT, RB, B)} fill={FERN} fillOpacity=".07" />
          <path d={`${P(T, RT, RB, B, LB, LT)}M${C.join(' ')}L${T.join(' ')}M${C.join(' ')}L${B.join(' ')}`} fill="none" stroke={MINT} strokeOpacity=".55" strokeWidth="1.4" strokeLinejoin="round" />
          <path d={`M${LT.join(' ')}L${C.join(' ')}L${RT.join(' ')}`} fill="none" stroke={MINT} strokeOpacity=".55" strokeWidth="1.4" />
          <path d={q} fill="none" stroke={FERN} strokeWidth="18" strokeLinecap="round" opacity=".45" filter={`url(#${u}blur)`} />
          <path d={q} fill="none" stroke={IVORY} strokeWidth="10" strokeLinecap="round" />
          <circle cx="183" cy="178" r="6.5" fill={IVORY} />
        </g>
        <g transform="rotate(-14 180 150)">
          <path d="M336 150A156 36 0 0 1 24 150" fill="none" stroke={FERN} strokeOpacity=".7" strokeWidth="1.8" />
          <circle cx={moon[0]} cy={moon[1]} r="12" fill={`url(#${u}halo)`} />
          <circle cx={moon[0]} cy={moon[1]} r="5" fill={MINT} />
        </g>
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- leaderboard podium

const initials = (name = '') => name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export function Podium({ leaders, fmt }) {
  return (
    <div className="podium" role="list" aria-label="Top three traders">
      {[2, 1, 3].map((rank) => {
        const l = leaders?.[rank - 1];
        return (
          <div className={`pod pod-${rank}`} key={rank} role="listitem">
            <div className="pod-who">
              {l ? (
                <>
                  <span className="pod-avatar">{initials(l.name) || '•'}</span>
                  <b>{l.name}</b>
                  <span className="pod-ret">{fmt(l.profitPct)}</span>
                </>
              ) : (
                <>
                  <span className="pod-avatar open">?</span>
                  <b>Open spot</b>
                  <span className="pod-ret faint">Could be you</span>
                </>
              )}
            </div>
            <div className="pod-block"><span className="pod-rank">{rank}</span></div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- closing banner: the account you could trade

function CoinSvg({ sym, size, className, style }) {
  const u = useUid();
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} style={style} aria-hidden="true">
      <Defs u={u} />
      <Coin u={u} cx={50} cy={50} r={30} sym={sym} />
    </svg>
  );
}

export function CtaArt({ size = 200000, split = 80, lev = 100, fmt }) {
  const [ref, inView] = useInView();
  const line = 'M0 62 C24 60 38 50 60 53 S96 40 118 44 S150 30 172 33 S206 18 228 20 S262 10 290 6';
  return (
    <div className={`cta-art ${inView ? 'is-in' : ''}`} ref={ref} aria-hidden="true">
      <div className="cta-card cta-card-back" />
      <div className="cta-card">
        <div className="cta-card-top">
          <LogoMark size={22} />
          <span>My Block Trade</span>
          <span className="cta-chip"><ShieldCheck size={13} />Funded</span>
        </div>
        <div className="cta-card-bal">
          <span>Account balance</span>
          <b>{fmt(size)}</b>
        </div>
        <svg viewBox="0 0 290 70" className="cta-spark" preserveAspectRatio="none">
          <defs>
            <linearGradient id="ctaSparkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#7CC9A0" stopOpacity=".35" />
              <stop offset="1" stopColor="#7CC9A0" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line} L290 70 L0 70Z`} fill="url(#ctaSparkFill)" className="art-fadein" />
          <path d={line} fill="none" stroke="#A8E6C4" strokeWidth="2.2" vectorEffect="non-scaling-stroke" pathLength="1" className="art-draw" />
        </svg>
        <div className="cta-card-foot">
          <span><b>{split}%</b>profit split</span>
          <span><b>1:{lev}</b>leverage</span>
          <span><b>24/7</b>markets</span>
        </div>
      </div>
      <CoinSvg sym="btc" size={96} className="cta-coin c1" />
      <CoinSvg sym="eth" size={64} className="cta-coin c2" />
      <CoinSvg sym="usdt" size={52} className="cta-coin c3" />
    </div>
  );
}
