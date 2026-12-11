import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/store.jsx';
import { get } from '../../lib/api.js';
import { usePrices } from '../../lib/socket.js';
import { startSpace } from '../../lib/space.js';
import { money, pct, price, base, plainPct } from '../../lib/format.js';
import ProgramPicker from '../../components/ProgramPicker.jsx';
import { FaqList } from './Faq.jsx';
import { LeaderTable } from './Leaderboard.jsx';
import HowItWorks from './HowItWorks.jsx';
import { FloorsArt, PayoutArt, AskArt, Podium, CtaArt } from '../../components/Art.jsx';

function Markets() {
  const prices = usePrices();
  const syms = ['BTCUSDT', 'ETHUSDT'].filter((x) => prices[x]);
  return (
    <div className="markets" aria-label="Live prices">
      <span className="live-dot">Live</span>
      {syms.map((x) => (
        <span key={x}>
          <b>{base(x)}</b>
          {price(prices[x].last)}
          <span className={prices[x].change >= 0 ? 'up' : 'down'}>{pct(prices[x].change)}</span>
        </span>
      ))}
    </div>
  );
}

const sizeShort = (n) => (n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);

function HeroVideo() {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => { if (mq.matches) v.pause(); else v.play().catch(() => {}); };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return (
    <video ref={ref} className="hero-video" autoPlay muted loop playsInline preload="auto" poster="/media/hero-loop-v4-poster.jpg" aria-hidden="true">
      <source src="/media/hero-loop-v4.webm" type="video/webm" />
      <source src="/media/hero-loop-v4.mp4" type="video/mp4" />
    </video>
  );
}

export function useChooseProgram() {
  const { user } = useApp();
  const nav = useNavigate();
  return (program, size) => {
    const target = `/app/new?program=${program.id}&size=${size}`;
    if (user) nav(target);
    else nav(`/register?next=${encodeURIComponent(target)}`);
  };
}

export default function Home() {
  const { programs, settings } = useApp();
  const choose = useChooseProgram();
  const [leaders, setLeaders] = useState(null);
  const heroRef = useRef(null);
  useEffect(() => (heroRef.current ? startSpace(heroRef.current) : undefined), []);
  useEffect(() => {
    get('/public/leaderboard').then((d) => setLeaders(d.leaders.slice(0, 5))).catch(() => setLeaders([]));
  }, []);

  const list = programs || [];
  const heroProgram = list.find((p) => p.type === 'one_step') || list.find((p) => p.rules?.phases?.length) || null;
  const maxSize = Math.max(0, ...list.flatMap((p) => p.sizes.map((s) => s.size)));
  const maxSplit = Math.max(0, ...list.map((p) => p.rules?.profit_split || 0));
  const maxLev = Math.max(1, ...list.map((p) => p.rules?.max_leverage || 1));
  const ex = heroProgram?.rules?.phases?.[0];

  return (
    <>
      <section className="hero-v" ref={heroRef} aria-labelledby="heroTitle">
        <canvas className="space-stars" aria-hidden="true" />
        <canvas className="space-fore" aria-hidden="true" />
        <div className="hero-frame" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="hero-sig" aria-hidden="true"><span>My Block Trade // Crypto prop firm</span><span>Challenges open</span></div>
        <div className="hero-center">
          <div className="hero-stage"><HeroVideo /></div>
          <p className="hero-word" aria-hidden="true">My Block Trade</p>
        </div>
        <div className="hero-low">
          <div>
            <Markets />
            <h1 className="hero-tag" id="heroTitle">Prove it. We fund it.</h1>
            <p className="hero-sub">Trade crypto with up to {money(maxSize || 200000, 0)} of our capital.</p>
            <p className="hero-body">Pass a challenge on live market prices, then trade a funded account and keep up to {maxSplit || 80}% of the profit, paid in USDT.</p>
          </div>
          <div className="hero-right">
            <div className="hero-ctas">
              <a className="btn btn-primary btn-lg" href="#programs">Start a challenge</a>
              <a className="btn btn-ghost btn-lg" href="#rules">Read the rules</a>
            </div>
            <div className="hero-tick">
              <span><i className="dot" aria-hidden="true" /><b>Live</b>Challenges open</span>
              <span><b>{sizeShort(maxSize || 200000)}</b>Max account</span>
              <span><b>{maxSplit || 80}%</b>Profit split</span>
              <span><b>1:{maxLev}</b>Leverage</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="programs">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display h2">Pick a challenge</h2>
            <p>Every program uses the same terminal and the same live prices. They differ in how many phases you pass, how much room you get, and what you pay up front.</p>
          </div>
          {programs ? <ProgramPicker programs={programs} onChoose={choose} /> : <div className="picker" style={{ height: 420 }} />}
        </div>
      </section>

      <HowItWorks programs={programs} settings={settings} />

      <section className="section band" id="rules">
        <div className="wrap split">
          <div>
            <h2 className="display h2" style={{ marginBottom: 22 }}>Two ways to fail. Both are simple.</h2>
            <p className="muted" style={{ maxWidth: '30em' }}>
              The engine checks your equity, including open trades, twice a second. Stay above both floors and you can trade however you like.
            </p>
            <FloorsArt daily={ex?.daily_loss ?? 4} max={ex?.max_loss ?? 6} />
          </div>
          <ul className="breach-list">
            <li>
              <b>Daily loss limit</b>
              <span>Your equity can’t drop more than a set share of the starting balance below where the day began{ex ? ` (${plainPct(ex.daily_loss)} on the ${heroProgram.name})` : ''}. Days reset at 00:00 UTC.</span>
            </li>
            <li>
              <b>Max loss</b>
              <span>Your equity can never fall more than a set share below the starting balance{ex ? ` (${plainPct(ex.max_loss)} on the ${heroProgram.name})` : ''}. Trailing programs move the floor up with your highest balance.</span>
            </li>
            <li>
              <b>Everything else</b>
              <span>News trading, weekend holds, hedging, scalping and swing trades are all allowed. Go long or short on every pair.</span>
            </li>
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="wrap split split-center">
          <div>
            <h2 className="display h2" style={{ marginBottom: 22 }}>Paid in crypto, on a schedule you can see</h2>
            <p className="muted" style={{ maxWidth: '30em', marginBottom: 28 }}>
              Request a payout from your dashboard. Your profit share goes to the wallet you choose, and every payout shows its transaction hash once it’s sent.
            </p>
            <div className="facts facts-sm">
              <div className="fact"><b>{maxSplit || 80}%</b><span>of the profit is yours</span></div>
              <div className="fact"><b>{settings.first_payout_after_days ?? 7} days</b><span>from funding to your first payout</span></div>
              <div className="fact"><b>{money(settings.min_payout ?? 50, 0)}</b><span>minimum payout</span></div>
              <div className="fact"><b>USDT</b><span>{(settings.payout_networks || []).filter((n) => !n.startsWith('USDT')).join(', ') || 'BTC, ETH'} also available</span></div>
            </div>
            <Link className="btn btn-ghost" to="/faq" style={{ marginTop: 24 }}>Payout questions</Link>
          </div>
          <PayoutArt split={maxSplit || 80} first={settings.first_payout_after_days ?? 7} every={settings.payout_interval_days ?? 14} />
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="section-head">
            <h2 className="display h2">Leaderboard</h2>
            <p>Live ranking of active accounts by return. Names are shortened for privacy. <Link to="/leaderboard">See the full board</Link></p>
          </div>
          <Podium leaders={leaders} fmt={pct} />
          {leaders && leaders.length > 3 && <div style={{ marginTop: 28 }}><LeaderTable leaders={leaders.slice(3)} compact /></div>}
          {leaders && !leaders.length && <p className="podium-note">Accounts in profit show up here automatically. <Link to="/register">Start a challenge</Link> and take the first spot.</p>}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap split">
          <div>
            <h2 className="display h2">Questions</h2>
            <AskArt />
            <p className="muted ask-note">Can’t find your answer? Write to <a href={`mailto:${settings.support_email || 'support@myblocktrade.com'}`}>{settings.support_email || 'support@myblocktrade.com'}</a>.</p>
          </div>
          <div>
            <FaqList limit={6} />
            <p style={{ marginTop: 20 }}><Link to="/faq">All questions</Link></p>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="wrap">
          <div className="cta-bg" aria-hidden="true"><i className="cta-floor" /><i className="cta-stars" /></div>
          <div className="cta-copy">
            <h2 className="display h2">Your next trade could be on a {money(maxSize || 200000, 0)} account.</h2>
            <p>Pass one challenge and trade our capital on live crypto prices. Keep up to {maxSplit || 80}% of what you make.</p>
            <a className="btn btn-lg" href="#programs">Choose a challenge</a>
          </div>
          <CtaArt size={maxSize || 200000} split={maxSplit || 80} lev={maxLev} fmt={(n) => money(n, 2)} />
        </div>
      </section>
    </>
  );
}
