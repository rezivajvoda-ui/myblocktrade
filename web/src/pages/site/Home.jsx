import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/store.jsx';
import { get } from '../../lib/api.js';
import { usePrices } from '../../lib/socket.js';
import { money, pct, price, base, plainPct } from '../../lib/format.js';
import EnvelopeChart from '../../components/EnvelopeChart.jsx';
import ProgramPicker from '../../components/ProgramPicker.jsx';
import { FaqList } from './Faq.jsx';
import { LeaderTable } from './Leaderboard.jsx';

function Ticker() {
  const { settings } = useApp();
  const prices = usePrices();
  const syms = (settings.symbols || []).filter((s) => prices[s]);
  if (!syms.length) return <div className="ticker" style={{ height: 43 }} />;
  const items = [...syms, ...syms];
  return (
    <div className="ticker" aria-label="Live prices">
      <div className="ticker-track">
        {items.map((s, i) => {
          const p = prices[s];
          return (
            <span className="ticker-item" key={`${s}${i}`} aria-hidden={i >= syms.length}>
              <b>{base(s)}</b>
              <span>{price(p.last)}</span>
              <span className={p.change >= 0 ? 'up' : 'down'}>{pct(p.change)}</span>
            </span>
          );
        })}
      </div>
    </div>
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
  useEffect(() => {
    get('/public/leaderboard').then((d) => setLeaders(d.leaders.slice(0, 5))).catch(() => setLeaders([]));
  }, []);

  const list = programs || [];
  const heroProgram = list.find((p) => p.type === 'one_step') || list.find((p) => p.rules?.phases?.length) || null;
  const heroSize = heroProgram?.sizes?.find((s) => s.size === 10000)?.size || heroProgram?.sizes?.[0]?.size || 10000;
  const maxSize = Math.max(0, ...list.flatMap((p) => p.sizes.map((s) => s.size)));
  const maxSplit = Math.max(0, ...list.map((p) => p.rules?.profit_split || 0));
  const maxLev = Math.max(1, ...list.map((p) => p.rules?.max_leverage || 1));
  const ex = heroProgram?.rules?.phases?.[0];

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <h1 className="display h1">Trade crypto on our capital.</h1>
            <p className="lede">
              Pass a challenge on live market prices and trade a funded account up to {money(maxSize || 200000, 0)}. Keep up to {maxSplit || 80}% of the profit, paid in USDT.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary btn-lg" href="#programs">Choose a challenge</a>
              <a className="btn btn-ghost btn-lg" href="#rules">Read the rules</a>
            </div>
            <div className="hero-facts">
              <span><b>{(settings.symbols || []).length || 30}</b> crypto pairs</span>
              <span>Leverage up to <b>1:{maxLev}</b></span>
              <span><b>No</b> time limits</span>
              <span>Open <b>24/7</b></span>
            </div>
          </div>
          {heroProgram && <EnvelopeChart program={heroProgram} size={heroSize} />}
        </div>
      </section>

      <Ticker />

      <section className="section" id="programs">
        <div className="wrap">
          <div className="section-head">
            <h2 className="display h2">Pick a challenge</h2>
            <p>Every program uses the same terminal and the same live prices. They differ in how many phases you pass, how much room you get, and what you pay up front.</p>
          </div>
          {programs ? <ProgramPicker programs={programs} onChoose={choose} /> : <div className="picker" style={{ height: 420 }} />}
        </div>
      </section>

      <section className="section" id="how" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="section-head">
            <h2 className="display h2">From fee to first payout</h2>
            <p>Four steps, all from your dashboard. You don’t need an exchange account or a deposit.</p>
          </div>
          <ol className="steps" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            <li className="step">
              <div className="step-n">1</div>
              <h3 className="h3">Buy a challenge</h3>
              <p>Pay the one-time fee in USDT, BTC or ETH. Your account opens as soon as the payment confirms.</p>
            </li>
            <li className="step">
              <div className="step-n">2</div>
              <h3 className="h3">Pass the evaluation</h3>
              <p>Trade in the browser terminal. Reach the profit target without crossing the loss limits.</p>
            </li>
            <li className="step">
              <div className="step-n">3</div>
              <h3 className="h3">Get funded</h3>
              <p>We review your passed account and switch it to funded. Same terminal, same rules.</p>
            </li>
            <li className="step">
              <div className="step-n">4</div>
              <h3 className="h3">Get paid</h3>
              <p>Withdraw your share of the profit to your wallet: first after {settings.first_payout_after_days ?? 7} days, then every {settings.payout_interval_days ?? 14} days.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="section" id="rules" style={{ background: 'var(--ink)' }}>
        <div className="wrap split">
          <div>
            <h2 className="display h2" style={{ marginBottom: 22 }}>Two ways to fail. Both are simple.</h2>
            <p className="muted" style={{ maxWidth: '30em' }}>
              The engine checks your equity, including open trades, twice a second. Stay above both floors and you can trade however you like.
            </p>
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
        <div className="wrap split">
          <div>
            <h2 className="display h2" style={{ marginBottom: 22 }}>Paid in crypto, on a schedule you can see</h2>
            <p className="muted" style={{ maxWidth: '30em' }}>
              Request a payout from your dashboard. Your profit share goes to the wallet you choose, and every payout shows its transaction hash once it’s sent.
            </p>
            <Link className="btn btn-ghost" to="/faq">Payout questions</Link>
          </div>
          <div className="facts">
            <div className="fact"><b>{maxSplit || 80}%</b><span>of the profit is yours</span></div>
            <div className="fact"><b>{settings.first_payout_after_days ?? 7} days</b><span>from funding to your first payout</span></div>
            <div className="fact"><b>{money(settings.min_payout ?? 50, 0)}</b><span>minimum payout</span></div>
            <div className="fact"><b>USDT</b><span>{(settings.payout_networks || []).filter((n) => !n.startsWith('USDT')).join(', ') || 'BTC, ETH'} also available</span></div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="section-head">
            <h2 className="display h2">Leaderboard</h2>
            <p>Live ranking of active accounts by return. Names are shortened for privacy. <Link to="/leaderboard">See the full board</Link></p>
          </div>
          <LeaderTable leaders={leaders} compact />
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap split">
          <h2 className="display h2">Questions</h2>
          <div>
            <FaqList limit={6} />
            <p style={{ marginTop: 20 }}><Link to="/faq">All questions</Link></p>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="wrap">
          <h2 className="display h2" style={{ maxWidth: '14em' }}>Your next trade could be on a {money(maxSize || 200000, 0)} account.</h2>
          <a className="btn btn-lg" href="#programs">Choose a challenge</a>
        </div>
      </section>
    </>
  );
}
