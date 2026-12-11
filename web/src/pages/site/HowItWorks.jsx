// "From fee to first payout": four steps as tabs, each with a browser-window preview of that part of the platform.
import { useEffect, useRef, useState } from 'react';
import {
  CreditCard, ChartNoAxesColumn, ShieldCheck, Wallet, Check, CircleCheck, CircleDashed, FileText, History, Settings,
  ArrowLeft, ArrowRight, Star, EllipsisVertical, Lock, ChevronDown, ChartCandlestick, Undo2, Redo2, Maximize2, Copy, Clock,
} from 'lucide-react';
import { usePrices } from '../../lib/socket.js';
import { money, price as fmtPrice } from '../../lib/format.js';
import { useUid } from '../../components/Art.jsx';

const short = (n) => (n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);

// scale a fixed-size mockup down to the width it is given
function useFit(width) {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const on = () => setScale(Math.min(1, el.getBoundingClientRect().width / width));
    on();
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return [ref, scale];
}

function Frame({ url, label, children }) {
  const [ref, scale] = useFit(880);
  return (
    <figure className="bw-fit" ref={ref} style={{ height: 480 * scale }} aria-label={label} role="img">
      <div className="bw" style={{ transform: `scale(${scale})` }} aria-hidden="true">
        <div className="bw-top">
          <span className="bw-dots"><i /><i /><i /></span>
          <ArrowLeft size={15} /><ArrowRight size={15} />
          <span className="bw-url"><Lock size={11} />{url}</span>
          <Star size={15} /><EllipsisVertical size={15} />
        </div>
        <div className="bw-body">{children}</div>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- a chart that looks like a market

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CANDLES = (() => {
  const r = rng(7), out = [];
  const drift = (i) => (i < 14 ? 0.55 : i < 22 ? -0.6 : i < 32 ? -0.15 : i < 40 ? 0.25 : 0.62);
  let p = 100;
  for (let i = 0; i < 64; i++) {
    const o = p, c = o + drift(i) + (r() - 0.5) * 2.6;
    out.push({ o, c, h: Math.max(o, c) + r() * 1.3, l: Math.min(o, c) - r() * 1.3, v: 0.25 + r() * 0.75 });
    p = c;
  }
  return out;
})();

function MarketChart({ w = 520, h = 262 }) {
  const lo = Math.min(...CANDLES.map((c) => c.l)), hi = Math.max(...CANDLES.map((c) => c.h));
  const ch = h - 48, y = (v) => 8 + ((hi - v) / (hi - lo)) * (ch - 8);
  const step = w / CANDLES.length, bw = step * 0.56;
  return (
    <svg className="tm-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      {[0.2, 0.4, 0.6, 0.8].map((f) => <path key={f} d={`M0 ${ch * f}H${w}`} stroke="#EEF1EC" strokeOpacity=".05" />)}
      {[0.25, 0.5, 0.75].map((f) => <path key={f} d={`M${w * f} 0V${h}`} stroke="#EEF1EC" strokeOpacity=".04" />)}
      {CANDLES.map((c, i) => {
        const x = i * step + step / 2, up = c.c >= c.o, col = up ? '#4FB386' : '#D9605A';
        return (
          <g key={i}>
            <path d={`M${x} ${y(c.h)}V${y(c.l)}`} stroke={col} strokeWidth="1" />
            <rect x={x - bw / 2} y={y(Math.max(c.o, c.c))} width={bw} height={Math.max(1.2, Math.abs(y(c.o) - y(c.c)))} fill={col} />
            <rect x={x - bw / 2} y={h - c.v * 34} width={bw} height={c.v * 34} fill={col} opacity=".35" />
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- the four previews

function TerminalMock({ phase }) {
  const prices = usePrices();
  const btc = prices.BTCUSDT;
  return (
    <div className="tm">
      <div className="tm-side">
        {[['Trade', ChartNoAxesColumn, true], ['Progress', CircleDashed], ['Rules', FileText], ['History', History], ['Settings', Settings]].map(([t, I, on]) => (
          <span key={t} className={on ? 'on' : ''}><I size={14} />{t}</span>
        ))}
      </div>
      <div className="tm-main">
        <div className="tm-top">
          <div className="tm-chart">
            <div className="tm-tools">
              <span className="tm-pill">BTC/USDT <ChevronDown size={12} /></span>
              <span className="tm-pill">1h <ChevronDown size={12} /></span>
              <ChartCandlestick size={14} />
              <span>Indicators</span>
              <Undo2 size={13} /><Redo2 size={13} />
              <span className={`tm-price ${btc && btc.change < 0 ? 'down' : 'up'}`}>{btc ? fmtPrice(btc.last) : ''}</span>
              <Maximize2 size={13} />
            </div>
            <MarketChart />
          </div>
          <div className="tm-order">
            <div className="tm-seg"><span className="on">Market</span><span>Limit</span><span>Stop</span></div>
            <span className="tm-lbl">Side</span>
            <div className="tm-side2"><span className="buy">Buy</span><span>Sell</span></div>
            <span className="tm-lbl">Order size</span>
            <div className="tm-select">0.25 BTC<ChevronDown size={12} /></div>
            <span className="tm-lbl">Stop loss</span>
            <div className="tm-select">Optional<ChevronDown size={12} /></div>
            <div className="tm-btn">Place order</div>
          </div>
        </div>
        <div className="tm-progress">
          <div><span>Evaluation progress</span><div className="tm-bar"><i style={{ width: '72%' }} /></div></div>
          {[[`Profit target ${phase?.profit_target ?? 10}%`, 70], [`Max daily loss ${phase?.daily_loss ?? 4}%`, 58], [`Max drawdown ${phase?.max_loss ?? 6}%`, 84]].map(([t, v]) => (
            <div key={t}><span><CircleCheck size={13} className="ok" />{t}</span><div className="tm-bar"><i style={{ width: `${v}%` }} /></div></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Qr() {
  const r = rng(11), n = 21, cells = [];
  const finder = (x, y) => (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && r() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  const box = (x, y) => (
    <g key={`${x}${y}`}>
      <rect x={x + 0.5} y={y + 0.5} width="6" height="6" fill="none" stroke="#EEF1EC" strokeWidth="1" />
      <rect x={x + 2} y={y + 2} width="3" height="3" />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" className="mk-qr" fill="#EEF1EC">
      <rect x="-1" y="-1" width="23" height="23" fill="#050a07" />
      {cells}{box(0, 0)}{box(n - 7, 0)}{box(0, n - 7)}
    </svg>
  );
}

function CoinDot({ sym }) {
  return <span className={`mk-coin ${sym}`}>{sym === 'btc' ? '₿' : sym === 'eth' ? 'Ξ' : '₮'}</span>;
}

function BuyMock({ programs, program }) {
  const sizes = program?.sizes || [];
  const pick = sizes.find((s) => s.size === 25000) || sizes[Math.min(2, sizes.length - 1)] || { size: 25000, price: 199 };
  const ph = program?.rules?.phases?.[0];
  return (
    <div className="mk mk-buy">
      <div className="mk-card">
        <p className="mk-h">New challenge</p>
        <div className="mk-chips">{programs.slice(0, 4).map((p) => <span key={p.id} className={p.id === program?.id ? 'on' : ''}>{p.name}</span>)}</div>
        <p className="mk-lbl">Account size</p>
        <div className="mk-chips">{sizes.map((s) => <span key={s.size} className={s.size === pick.size ? 'on' : ''}>{short(s.size)}</span>)}</div>
        <div className="mk-rows">
          <div><span>Profit target</span><b>{ph?.profit_target ?? 10}%</b></div>
          <div><span>Daily loss limit</span><b>{ph?.daily_loss ?? 4}%</b></div>
          <div><span>Max loss</span><b>{ph?.max_loss ?? 6}%</b></div>
          <div><span>Profit split</span><b>{program?.rules?.profit_split ?? 80}%</b></div>
          <div><span>Leverage</span><b>up to 1:{program?.rules?.max_leverage ?? 50}</b></div>
        </div>
      </div>
      <div className="mk-card">
        <p className="mk-lbl">Order summary</p>
        <p className="mk-h">{program?.name || '1-Step Challenge'} · {money(pick.size, 0)}</p>
        <div className="mk-rows"><div><span>One-time fee</span><b>{money(pick.price, 0)}</b></div></div>
        <p className="mk-lbl">Pay with</p>
        <div className="mk-chips"><span className="on"><CoinDot sym="usdt" />USDT</span><span><CoinDot sym="btc" />BTC</span><span><CoinDot sym="eth" />ETH</span></div>
        <div className="mk-pay">
          <Qr />
          <div>
            <span className="mk-lbl">Send exactly</span>
            <b className="mk-amt">{pick.price.toFixed(2)} USDT</b>
            <span className="mk-addr">TQ9xr…f3Lp <Copy size={11} /></span>
          </div>
        </div>
        <div className="mk-ok"><CircleCheck size={15} />Payment confirmed. Your account is ready.</div>
      </div>
    </div>
  );
}

function FundedMock({ program, size, split }) {
  const ph = program?.rules?.funded || program?.rules?.phases?.[0];
  const spark = 'M0 60 C30 58 50 52 80 54 S130 40 160 44 S210 30 240 32 S290 18 320 20 S370 12 400 8';
  return (
    <div className="mk mk-funded">
      <div className="mk-head">
        <div><p className="mk-lbl">Account #1042</p><p className="mk-h">{program?.name || '1-Step Challenge'} · {money(size, 0)}</p></div>
        <span className="mk-badge"><ShieldCheck size={14} />Funded</span>
      </div>
      <div className="mk-steps">
        {['Evaluation passed', 'Review approved', 'Account funded'].map((t, i) => (
          <div key={t} className="mk-step"><span><Check size={13} /></span><b>{t}</b>{i < 2 && <i />}</div>
        ))}
      </div>
      <div className="mk-stats">
        <div className="mk-card"><span className="mk-lbl">Balance</span><b className="mk-big">{money(size, 2)}</b></div>
        <div className="mk-card"><span className="mk-lbl">Your profit share</span><b className="mk-big">{split}%</b></div>
        <div className="mk-card"><span className="mk-lbl">Daily loss limit</span><b className="mk-big">{ph?.daily_loss ?? 4}%</b></div>
        <div className="mk-card"><span className="mk-lbl">Max loss</span><b className="mk-big">{ph?.max_loss ?? 6}%</b></div>
      </div>
      <div className="mk-card mk-eq">
        <div className="mk-head"><span className="mk-lbl">Equity since funding</span><span className="mk-lbl"><Clock size={11} /> First payout window opens soon</span></div>
        <svg viewBox="0 0 400 70" preserveAspectRatio="none">
          <defs><linearGradient id="mkEq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7CC9A0" stopOpacity=".3" /><stop offset="1" stopColor="#7CC9A0" stopOpacity="0" /></linearGradient></defs>
          <path d={`${spark} L400 70 L0 70Z`} fill="url(#mkEq)" />
          <path d={spark} fill="none" stroke="#A8E6C4" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </div>
  );
}

function PayoutMock({ split, first, every, networks }) {
  const net = networks[0] || 'USDT (TRC20)';
  const rows = [['$1,488.00', net, '7f3a…c91e'], ['$926.40', 'BTC', 'b81d…04a7'], ['$640.00', networks.find((n) => n === 'ETH') || 'ETH', '0x5c…e2f9']];
  return (
    <div className="mk mk-payout">
      <div className="mk-card">
        <p className="mk-h">Request payout</p>
        <div className="mk-rows">
          <div><span>Profit on account</span><b>$1,860.00</b></div>
          <div><span>Your share ({split}%)</span><b className="up">$1,488.00</b></div>
        </div>
        <p className="mk-lbl">Network</p>
        <div className="tm-select">{net}<ChevronDown size={12} /></div>
        <p className="mk-lbl">Wallet address</p>
        <div className="tm-select">TQ9xrL4k…f3Lp</div>
        <div className="tm-btn">Request payout</div>
        <p className="mk-lbl" style={{ marginTop: 10 }}><Clock size={11} /> First payout after {first} days, then every {every} days</p>
      </div>
      <div className="mk-card">
        <p className="mk-h">Payout history</p>
        <div className="mk-hist">
          {rows.map(([a, n, tx]) => (
            <div key={tx}>
              <div><b>{a}</b><span className="mk-lbl">{n}</span></div>
              <div><span className="mk-paid"><CircleCheck size={12} />Paid</span><span className="mk-tx">tx {tx}</span></div>
            </div>
          ))}
        </div>
        <div className="mk-rows" style={{ marginTop: 'auto' }}>
          <div><span>Total paid out</span><b>$3,054.40</b></div>
          <div><span>Next payout window</span><b>in {every} days</b></div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- small illustrations for the other steps

function CardIllo() {
  const u = useUid();
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <defs>
        <linearGradient id={`${u}c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1B2D23" /><stop offset="1" stopColor="#040806" /></linearGradient>
        <linearGradient id={`${u}e`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#A8E6C4" stopOpacity=".9" /><stop offset="1" stopColor="#1F6B47" stopOpacity=".3" /></linearGradient>
        <radialGradient id={`${u}h`}><stop offset="0" stopColor="#7CC9A0" stopOpacity=".55" /><stop offset="1" stopColor="#7CC9A0" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="70" cy="94" rx="52" ry="10" fill={`url(#${u}h)`} />
      <g transform="translate(70 54) rotate(-14) skewX(-10) translate(-48 -31)">
        <rect width="96" height="62" rx="9" fill={`url(#${u}c)`} stroke={`url(#${u}e)`} strokeWidth="1.6" />
        <rect x="12" y="20" width="17" height="13" rx="3" fill="#C9D1CC" opacity=".85" />
        <path d="M12 26.5H29M20.5 20V33" stroke="#5F6B64" strokeWidth=".8" />
        <path d="M76 15a6 6 0 0 1 0 10M80 12a10 10 0 0 1 0 16M84 9a14 14 0 0 1 0 22" fill="none" stroke="#EEF1EC" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="12" y="45" width="44" height="4" rx="2" fill="#EEF1EC" opacity=".16" />
        <path d="M2 60.5H94" stroke="#7CC9A0" strokeOpacity=".8" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function ChartIllo() {
  const u = useUid();
  const c = [[78, 70, 66, 82], [70, 74, 66, 78], [74, 58, 54, 76], [58, 48, 44, 62], [48, 30, 26, 52]];
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <defs>
        <linearGradient id={`${u}g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7CC9A0" stopOpacity=".2" /><stop offset="1" stopColor="#7CC9A0" stopOpacity=".03" /></linearGradient>
        <radialGradient id={`${u}h`}><stop offset="0" stopColor="#7CC9A0" stopOpacity=".5" /><stop offset="1" stopColor="#7CC9A0" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="70" cy="96" rx="50" ry="9" fill={`url(#${u}h)`} />
      <rect x="22" y="14" width="96" height="78" rx="12" fill={`url(#${u}g)`} stroke="#A8E6C4" strokeOpacity=".5" />
      <path d="M30 26H110" stroke="#7CC9A0" strokeDasharray="4 4" strokeWidth="1.2" />
      {c.map(([o, cl, h, l], i) => {
        const x = 38 + i * 16, col = cl < o ? '#7CC9A0' : '#E8776F';
        return <g key={i}><path d={`M${x} ${h}V${l}`} stroke={col} strokeWidth="1.4" /><rect x={x - 4.5} y={Math.min(o, cl)} width="9" height={Math.abs(o - cl)} rx="1.5" fill={col} /></g>;
      })}
    </svg>
  );
}

function ShieldIllo() {
  const u = useUid();
  const outer = 'M70 6L106 19V49C106 74 90 92 70 103C50 92 34 74 34 49V19Z';
  const inner = 'M70 17L96 26.5V49C96 68 85 82 70 91C55 82 44 68 44 49V26.5Z';
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <defs>
        <linearGradient id={`${u}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A8E6C4" /><stop offset=".45" stopColor="#3F9A6E" /><stop offset="1" stopColor="#123623" /></linearGradient>
        <radialGradient id={`${u}h`}><stop offset="0" stopColor="#7CC9A0" stopOpacity=".55" /><stop offset="1" stopColor="#7CC9A0" stopOpacity="0" /></radialGradient>
        <filter id={`${u}b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      <circle cx="70" cy="54" r="52" fill={`url(#${u}h)`} opacity=".7" />
      <path d={outer} fill={`url(#${u}s)`} stroke="#A8E6C4" strokeWidth="1.2" />
      <path d={inner} fill="#0B2418" fillOpacity=".88" stroke="#7CC9A0" strokeOpacity=".55" />
      <path d="M56 53L66 63L85 42" fill="none" stroke="#7CC9A0" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity=".6" filter={`url(#${u}b)`} />
      <path d="M56 53L66 63L85 42" fill="none" stroke="#A8E6C4" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40 22L70 11" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function WalletIllo() {
  const u = useUid();
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <defs>
        <linearGradient id={`${u}w`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1D3B2A" /><stop offset="1" stopColor="#050C08" /></linearGradient>
        <linearGradient id={`${u}e`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#A8E6C4" stopOpacity=".85" /><stop offset="1" stopColor="#1F6B47" stopOpacity=".3" /></linearGradient>
        <radialGradient id={`${u}h`}><stop offset="0" stopColor="#7CC9A0" stopOpacity=".55" /><stop offset="1" stopColor="#7CC9A0" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="70" cy="96" rx="52" ry="10" fill={`url(#${u}h)`} />
      <g transform="rotate(-6 70 56)">
        <rect x="36" y="16" width="64" height="32" rx="5" fill="#1F6B47" stroke="#A8E6C4" strokeOpacity=".6" />
        <path d="M44 26H76" stroke="#EEF1EC" strokeOpacity=".35" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="26" y="30" width="90" height="62" rx="12" fill={`url(#${u}w)`} stroke={`url(#${u}e)`} strokeWidth="1.5" />
        <rect x="31" y="35" width="80" height="52" rx="9" fill="none" stroke="#7CC9A0" strokeOpacity=".22" strokeDasharray="2 3" />
        <rect x="88" y="48" width="36" height="26" rx="10" fill="#0E2419" stroke={`url(#${u}e)`} strokeWidth="1.3" />
        <circle cx="111" cy="61" r="9" fill={`url(#${u}h)`} />
        <circle cx="111" cy="61" r="4.5" fill="#A8E6C4" />
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- the section

export default function HowItWorks({ programs, settings }) {
  const list = programs || [];
  const program = list.find((p) => p.type === 'one_step') || list[0];
  const phase = program?.rules?.phases?.[0];
  const split = Math.max(0, ...list.map((p) => p.rules?.profit_split || 0)) || 80;
  const first = settings.first_payout_after_days ?? 7, every = settings.payout_interval_days ?? 14;
  const networks = settings.payout_networks || [];
  const coins = [...new Set(networks.map((n) => n.split(' ')[0]))].join(', ') || 'USDT, BTC or ETH';
  const size = (program?.sizes || []).find((s) => s.size === 25000)?.size || 25000;

  const STEPS = [
    {
      key: 'buy', tab: 'Buy', Icon: CreditCard, Illo: CardIllo, url: 'myblocktrade.com/app/new',
      label: 'Preview of the checkout: pick a program and size, then pay in crypto',
      text: 'Pick a program and account size, then pay the one-time fee in USDT, BTC or ETH. Your account opens as soon as the payment confirms.',
      card: 'Pay the one-time fee in USDT, BTC or ETH. Your account opens as soon as the payment confirms.',
      checks: ['No exchange account or deposit needed', 'Pay from any crypto wallet', 'Your account opens on confirmation'],
      view: <BuyMock programs={list} program={program} />,
    },
    {
      key: 'evaluate', tab: 'Evaluate', Icon: ChartNoAxesColumn, Illo: ChartIllo, url: 'myblocktrade.com/app/trade',
      label: 'Preview of the trading terminal with a live BTC/USDT chart and evaluation progress',
      text: 'Trade in the browser terminal and hit the profit target within the rules. Stay consistent and protect your drawdown to move forward.',
      card: 'Trade in the browser terminal. Reach the profit target without crossing the loss limits.',
      checks: ['Trade live in a realistic terminal', 'Follow clear risk rules', 'Track your progress in real time'],
      view: <TerminalMock phase={phase} />,
    },
    {
      key: 'funded', tab: 'Funded', Icon: ShieldCheck, Illo: ShieldIllo, url: 'myblocktrade.com/app/accounts/1042',
      label: 'Preview of a funded account after review',
      text: `We review your passed account and switch it to funded. Same terminal, same rules, and now you keep up to ${split}% of the profit.`,
      card: 'We review your passed account and switch it to funded. Same terminal, same rules.',
      checks: ['Reviewed soon after you pass', 'The terminal and rules you know', `Keep up to ${split}% of the profit`],
      view: <FundedMock program={program} size={size} split={split} />,
    },
    {
      key: 'payout', tab: 'Payout', Icon: Wallet, Illo: WalletIllo, url: 'myblocktrade.com/app/wallet',
      label: 'Preview of a payout request and payout history',
      text: `Request a payout from your dashboard and choose your wallet: first after ${first} days, then every ${every} days. Every payout shows its transaction hash.`,
      card: `Withdraw your share of the profit to your wallet: first after ${first} days, then every ${every} days.`,
      checks: [`Paid in ${coins}`, `First after ${first} days, then every ${every}`, 'A transaction hash on every payout'],
      view: <PayoutMock split={split} first={first} every={every} networks={networks} />,
    },
  ];

  const [active, setActive] = useState(1);
  const tabs = useRef([]);
  const s = STEPS[active];
  const go = (i) => { setActive(i); tabs.current[i]?.focus(); };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') go((active + 1) % 4);
    else if (e.key === 'ArrowLeft') go((active + 3) % 4);
  };

  return (
    <section className="section how" id="how">
      <div className="wrap">
        <h2 className="display h2 how-title">From fee to first payout</h2>
        <div className="how-tabs" role="tablist" aria-label="Steps" onKeyDown={onKey}>
          {STEPS.map((x, i) => (
            <button key={x.key} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`how-tab-${x.key}`}
              aria-selected={i === active} aria-controls="how-panel" tabIndex={i === active ? 0 : -1} className="how-tab" onClick={() => setActive(i)}>
              <x.Icon size={18} aria-hidden="true" />{x.tab}
            </button>
          ))}
        </div>

        <div className="how-main" role="tabpanel" id="how-panel" aria-labelledby={`how-tab-${s.key}`} key={s.key}>
          <div className="how-copy">
            <p className="how-count">Step {active + 1} of 4</p>
            <div className="stepper" aria-hidden="true">
              {STEPS.map((x, i) => (
                <span key={x.key} className="stepper-item">
                  {i > 0 && <b className={i <= active ? 'done' : ''} />}
                  <i className={i < active ? 'done' : i === active ? 'on' : ''}>{i < active ? <Check size={13} strokeWidth={2.5} /> : i + 1}</i>
                </span>
              ))}
            </div>
            <h3 className="how-h">{s.tab}</h3>
            <p>{s.text}</p>
            <ul className="how-checks">
              {s.checks.map((c) => <li key={c}><span><Check size={13} strokeWidth={2.5} /></span>{c}</li>)}
            </ul>
          </div>
          <Frame url={s.url} label={s.label}>{s.view}</Frame>
        </div>

        <div className="how-rest">
          {STEPS.map((x, i) => (i === active ? null : (
            <button key={x.key} type="button" className="how-card" onClick={() => setActive(i)} aria-label={`Show step ${i + 1}: ${x.tab}`}>
              <span className="how-illo"><x.Illo /></span>
              <span>
                <b><span className="n">{i + 1}</span>{x.tab}</b>
                <span className="how-card-text">{x.card}</span>
              </span>
            </button>
          )))}
        </div>
      </div>
    </section>
  );
}
