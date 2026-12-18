// Managers' dashboard main screen: sales, traders, payouts and risk, live activity.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, ArrowDownRight, Minus, UserPlus, ShoppingCart, BadgeCheck, Hourglass, ShieldCheck, CircleX, Banknote,
  CandlestickChart, TriangleAlert, Table2, ChartColumn, ShieldAlert, CircleCheck,
} from 'lucide-react';
import { get } from '../../lib/api.js';
import { money } from '../../lib/format.js';
import { Loading, Empty } from '../../components/ui.jsx';
import { useLive } from './DashLayout.jsx';
import { C, ColumnChart, BarList, SegmentBar, Sparkline, RoomMeter, compactMoney } from './charts.jsx';

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const n = (v) => Number(v) || 0;
const count = (v) => n(v).toLocaleString('en-US');
const dayLabel = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const ago = (t) => {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};
const PHASE = { phase1: 'Phase 1', phase2: 'Phase 2', funded: 'Funded' };

function Delta({ now, prev, days, good = 'up' }) {
  if (!prev) return <span className="delta flat"><Minus size={14} aria-hidden="true" />Nothing in the {days} days before</span>;
  const ch = ((now - prev) / prev) * 100;
  const up = ch > 0.05, down = ch < -0.05;
  const tone = !up && !down ? 'flat' : (up === (good === 'up') ? 'good' : 'bad');
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span className={`delta ${tone}`}>
      <Icon size={14} aria-hidden="true" />
      {up ? '+' : down ? '−' : ''}{Math.abs(ch).toFixed(Math.abs(ch) < 10 ? 1 : 0)}% vs the {days} days before
    </span>
  );
}

function Tile({ label, value, sub, to, children, tone }) {
  const body = (
    <>
      <span className="tile-label">{tone === 'attn' && <TriangleAlert size={14} aria-hidden="true" />}{label}</span>
      <span className="tile-value">{value}</span>
      {sub && <span className="tile-sub">{sub}</span>}
      {children}
    </>
  );
  return to ? <Link className={`tile tile-link ${tone || ''}`} to={to}>{body}</Link> : <div className={`tile ${tone || ''}`}>{body}</div>;
}

function Card({ title, sub, action, children, className = '' }) {
  return (
    <section className={`dcard ${className}`}>
      <div className="dcard-head">
        <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- live activity

const ACT = {
  signup: [UserPlus, 'neutral', (a) => <><b>{a.who}</b> signed up</>],
  order: [ShoppingCart, 'neutral', (a) => <><b>{a.who}</b> bought {a.detail}</>],
  phase_passed: [BadgeCheck, 'good', (a) => <><b>{a.who}</b> {/started/.test(a.detail || '') ? 'passed phase 1' : 'passed the challenge'}</>],
  review: [Hourglass, 'attention', (a) => <><b>{a.who}</b> passed and is waiting for your review</>],
  awaiting_fee: [Hourglass, 'neutral', (a) => <><b>{a.who}</b> passed, activation fee due</>],
  funded: [ShieldCheck, 'good', (a) => <><b>{a.who}</b> is now funded</>],
  failed: [CircleX, 'bad', (a) => <><b>{a.who}</b> {/^Daily/.test(a.detail || '') ? 'hit the daily loss limit' : /^Maximum/.test(a.detail || '') ? 'hit the max loss limit' : 'was closed by an admin'}</>],
  payout: [Banknote, 'attention', (a) => <><b>{a.who}</b> asked for a payout</>],
  payout_paid: [Banknote, 'good', (a) => <>Payout sent to <b>{a.who}</b></>],
  payout_rejected: [Banknote, 'bad', (a) => <>Payout to <b>{a.who}</b> rejected</>],
  trade: [CandlestickChart, 'neutral', (a) => <><b>{a.who}</b> closed {String(a.detail || '').replace('USDT', '/USDT')}</>],
};

function payoutAmount(a) {
  const m = /\$([\d,.]+)/.exec(a.detail || '');
  return m ? `$${m[1]}` : null;
}

function Feed({ items }) {
  if (!items) return <Loading />;
  if (!items.length) return <p className="dash-empty">Signups, orders, passes and payouts show up here as they happen.</p>;
  return (
    <ol className="feed">
      {items.map((a, i) => {
        const [Icon, tone, text] = ACT[a.kind] || [Minus, 'neutral', () => a.kind];
        const amt = a.kind === 'order' ? money(a.amount, 0) : a.kind === 'trade' ? `${n(a.amount) >= 0 ? '+' : '−'}${money(Math.abs(n(a.amount)))}` : a.kind.startsWith('payout') ? payoutAmount(a) : null;
        const inner = (
          <>
            <span className={`feed-icon t-${tone}`}><Icon size={15} aria-hidden="true" /></span>
            <span className="feed-text">{text(a)}<small>{ago(a.at)}{a.login ? ` · ${a.login}` : ''}</small></span>
            {amt && <span className={`feed-amt ${a.kind === 'trade' ? (n(a.amount) >= 0 ? 'up' : 'down') : ''}`}>{amt}</span>}
          </>
        );
        return (
          <li key={`${a.kind}-${a.at}-${i}`}>
            {a.account_id ? <Link to={`/dashboard/accounts/${a.account_id}`}>{inner}</Link> : <div>{inner}</div>}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- page

export default function Overview() {
  const { live } = useLive() || {};
  const [days, setDays] = useState(30);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [table, setTable] = useState(false);
  const load = useCallback((x) => {
    setBusy(true);
    return get(`/admin/dashboard?days=${x}`).then(setD).catch((e) => setD((old) => old || { error: e.message })).finally(() => setBusy(false));
  }, []);
  useEffect(() => { load(days); }, [days, load]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(days); }, 60000);
    return () => clearInterval(t);
  }, [days, load]);

  if (!d) return <Loading />;
  if (d.error) return <Empty title="Couldn’t load the dashboard">{d.error}</Empty>;

  const s = d.sales, t = d.traders, pf = d.passFail, po = d.payouts, f = d.funnel;
  const lv = live?.live || d.live;
  const counts = live?.counts;
  const review = counts ? counts.review : t.review;
  const fee = counts ? counts.awaiting_fee : t.awaiting_fee;
  const pending = counts ? counts.payouts : po.pending;
  const pendingAmt = counts ? counts.payouts_amount : po.pending_amount;
  const kyc = counts?.kyc || 0;
  const period = `last ${days} days`;
  const fm = d.firm;
  const ratio = fm.payout_ratio;
  const ratioTone = ratio == null ? ['flat', ''] : ratio <= 0.4 ? ['good', 'Healthy'] : ratio <= 0.7 ? ['warning', 'Watch this'] : ['critical', 'Too high'];

  const daily = d.daily.map((x) => ({ key: x.day, label: dayLabel(x.day), value: n(x.revenue), orders: x.orders }));
  const coins = d.byCoin.map((c) => ({ label: c.coin, value: n(c.revenue), orders: c.orders }));
  const coinParts = [...coins.slice(0, 3).map((c, i) => ({ ...c, color: C.cat[i], ink: i === 0 ? '#fff' : '#04100a' }))];
  if (coins.length > 3) coinParts.push({ label: 'Other', value: coins.slice(3).reduce((a, c) => a + c.value, 0), color: C.other, ink: '#fff' });
  const decided = n(pf.passes) + n(pf.eval_fails);
  const passRate = decided ? Math.round((n(pf.passes) / decided) * 100) : null;
  const reasonColor = { 'Daily loss limit': C.cat[0], 'Max loss limit': C.cat[1], 'Closed by admin': C.cat[2] };
  const funnel = [
    ['Challenges started', f.started], ['Passed the evaluation', f.passed], ['Funded', f.funded], ['Received a payout', f.paid_out],
  ].map(([label, v]) => ({ label, value: n(v), sub: f.started ? `${Math.round((n(v) / f.started) * 100)}% of started` : null }));

  return (
    <div className="ov">
      <header className="ov-head">
        <div>
          <h1>Overview</h1>
          <p><span className="live-dot" aria-hidden="true" />Live · updated {new Date(live?.at || d.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>
        </div>
        <div className="range" role="group" aria-label="Date range">
          {RANGES.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={days === v} className={days === v ? 'on' : ''} onClick={() => setDays(v)}>{l}</button>
          ))}
        </div>
      </header>

      {(review > 0 || fee > 0 || pending > 0 || kyc > 0) && (
        <div className="dash-attention" role="status">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>
            Waiting for you:{' '}
            {review > 0 && <Link to="/dashboard/accounts?status=review">{review} account{review === 1 ? '' : 's'} to review</Link>}
            {review > 0 && pending > 0 && ' · '}
            {pending > 0 && <Link to="/dashboard/payouts">{pending} payout{pending === 1 ? '' : 's'} to send ({money(pendingAmt, 0)})</Link>}
            {kyc > 0 && (review > 0 || pending > 0) && ' · '}
            {kyc > 0 && <Link to="/dashboard/kyc">{kyc} ID check{kyc === 1 ? '' : 's'}</Link>}
            {fee > 0 && <span className="muted">{(review > 0 || pending > 0 || kyc > 0) ? ' · ' : ''}{fee} activation fee{fee === 1 ? '' : 's'} unpaid</span>}
          </span>
        </div>
      )}

      <div className="ov-grid">
        <div className={`ov-main ${busy ? 'busy' : ''}`}>
          {/* ---------------- sales ---------------- */}
          <h2 className="band-title">Sales</h2>
          <div className="ov-row r-hero">
            <section className="dcard hero">
              <p className="hero-label">Revenue, {period}</p>
              <p className="hero-value">{money(s.revenue, 0)}</p>
              <Delta now={n(s.revenue)} prev={n(s.prev_revenue)} days={days} />
              <dl className="hero-facts">
                <div><dt>Orders</dt><dd>{count(s.orders)}</dd></div>
                <div><dt>Average order</dt><dd>{s.orders ? money(n(s.revenue) / s.orders, 0) : '—'}</dd></div>
                <div><dt>Discounts</dt><dd>{money(s.discounts, 0)}</dd></div>
              </dl>
              <dl className="hero-facts sm">
                <div><dt>Today</dt><dd>{money(s.today_revenue, 0)} · {count(s.today_orders)} order{s.today_orders === 1 ? '' : 's'}</dd></div>
                <div><dt>All time</dt><dd>{money(s.all_revenue, 0)} · {count(s.all_orders)} orders</dd></div>
              </dl>
            </section>
            <Card title="Revenue per day" sub={`Paid challenges and activation fees, ${period} (UTC days)`}
              action={<button type="button" className="icon-toggle" aria-pressed={table} onClick={() => setTable((x) => !x)}>{table ? <><ChartColumn size={14} aria-hidden="true" />Chart</> : <><Table2 size={14} aria-hidden="true" />Table</>}</button>}>
              {table ? (
                <div className="mini-table-wrap">
                  <table className="table mini"><thead><tr><th>Day</th><th className="right">Orders</th><th className="right">Revenue</th></tr></thead>
                    <tbody>{[...daily].reverse().map((x) => <tr key={x.key}><td>{x.label}</td><td className="right">{x.orders}</td><td className="right">{money(x.value, 0)}</td></tr>)}</tbody></table>
                </div>
              ) : (
                <ColumnChart data={daily} avgLabel="Average" tip={(x) => ({ value: money(x.value, 0), label: `${x.label} · ${x.orders} order${x.orders === 1 ? '' : 's'}` })} />
              )}
            </Card>
          </div>
          <div className="ov-row r-2">
            <Card title="Revenue by program" sub={period}>
              <BarList rows={d.byProgram.map((p) => ({ label: p.name, value: n(p.revenue), sub: `${p.orders} order${p.orders === 1 ? '' : 's'}` }))} empty="No sales in this period" />
            </Card>
            <Card title="Paid with" sub={`Share of revenue by coin, ${period}`}>
              <SegmentBar parts={coinParts} label="Revenue by coin" empty="No sales in this period" />
            </Card>
          </div>

          {/* ---------------- profit ---------------- */}
          <h2 className="band-title">Profit</h2>
          <div className="tiles">
            <Tile label={`Net profit, ${period}`} value={money(fm.net, 0)} sub="Sales minus payouts and affiliate commissions">
              <Delta now={fm.net} prev={fm.prev_net} days={days} />
            </Tile>
            <Tile label="Payout ratio" value={fm.payout_ratio == null ? '—' : `${Math.round(fm.payout_ratio * 100)}%`} sub="Paid to traders, out of every $100 of sales">
              {fm.payout_ratio != null && <span className={`ratio ratio-${ratioTone[0]}`}>{ratioTone[0] === 'good' ? <CircleCheck size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}{ratioTone[1]}</span>}
            </Tile>
            <Tile label={`Paid to traders, ${period}`} value={money(fm.payouts, 0)} to="/dashboard/payouts" />
            <Tile label={`Affiliate commissions, ${period}`} value={money(fm.commissions, 0)} to="/dashboard/affiliates" />
          </div>
          <Card title="By month" sub="Last 6 months, by the day money came in or went out">
            <div className="mini-table-wrap">
              <table className="table mini">
                <thead><tr><th>Month</th><th className="right">Sales</th><th className="right">Payouts</th><th className="right">Commissions</th><th className="right">Net profit</th><th className="right">Payout ratio</th></tr></thead>
                <tbody>{fm.months.map((m) => (
                  <tr key={m.month}>
                    <td>{new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</td>
                    <td className="right num">{money(m.revenue, 0)}</td>
                    <td className="right num">{money(m.payouts, 0)}</td>
                    <td className="right num">{money(m.commissions, 0)}</td>
                    <td className={`right num ${m.net < 0 ? 'down' : ''}`}><b>{money(m.net, 0)}</b></td>
                    <td className="right num">{Number(m.revenue) > 0 ? `${Math.round((Number(m.payouts) / Number(m.revenue)) * 100)}%` : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>

          {/* ---------------- traders ---------------- */}
          <h2 className="band-title">Traders</h2>
          <div className="tiles">
            <Tile label="Traders" value={count(t.traders)} sub={`${count(t.new_traders)} new in the ${period}`}>
              <Sparkline values={d.signups.map((x) => x.n)} />
            </Tile>
            <Tile label="In evaluation" value={count(n(t.phase1) + n(t.phase2))} sub={`${count(t.phase1)} in phase 1 · ${count(t.phase2)} in phase 2`} to="/dashboard/accounts?status=active" />
            <Tile label="Waiting for you" value={count(n(review) + n(fee))} sub={`${count(review)} to review · ${count(fee)} fee due`} to="/dashboard/accounts?status=review" tone={review > 0 ? 'attn' : ''} />
            <Tile label="Funded accounts" value={count(t.funded)} sub={`${compactMoney(t.funded_capital)} of funded capital`} />
          </div>
          <div className="ov-row r-2">
            <Card title="Pass rate" sub={`Finished evaluations, ${period}`}>
              <div className="rate">
                <span className="rate-value">{passRate == null ? '—' : `${passRate}%`}</span>
                <span className="rate-sub">{count(pf.passes)} passed · {count(pf.eval_fails)} failed{n(pf.funded_breaches) ? ` · ${count(pf.funded_breaches)} funded account${pf.funded_breaches === 1 ? '' : 's'} breached` : ''}</span>
              </div>
              <p className="dcard-sub-title">Why accounts failed</p>
              <SegmentBar label="Fail reasons" format={(v) => `${v}`} empty="No failed accounts in this period"
                parts={d.failReasons.map((r) => ({ label: r.reason, value: n(r.n), color: reasonColor[r.reason] || C.other, ink: r.reason === 'Daily loss limit' ? '#fff' : '#04100a' }))} />
            </Card>
            <Card title="From purchase to payout" sub={`Accounts started in the ${period}`}>
              <BarList rows={funnel} format={count} empty="No accounts started in this period" />
            </Card>
          </div>

          {/* ---------------- payouts and risk ---------------- */}
          <h2 className="band-title">Payouts and risk</h2>
          <div className="tiles">
            <Tile label="Payouts to send" value={money(pendingAmt, 0)} sub={`${count(pending)} request${pending === 1 ? '' : 's'} waiting`} to="/dashboard/payouts" tone={pending > 0 ? 'attn' : ''} />
            <Tile label={`Paid out, ${period}`} value={money(po.paid_range_amount, 0)} sub={`${count(po.paid_range)} payout${po.paid_range === 1 ? '' : 's'} · ${money(po.paid_all, 0)} all time`} />
            <Tile label="Profit owed right now" value={money(lv.profitOwed, 0)} sub="Traders’ share if every funded account withdrew today" />
            <Tile label="Affiliate commissions due" value={money(po.commissions_pending, 0)} to="/dashboard/affiliates" />
          </div>
          <div className="ov-row r-1">
            <Card title="Close to a loss limit" sub="Active accounts with under 35% of their loss allowance left, live">
              {lv.near.length ? (
                <div className="mini-table-wrap">
                  <table className="table mini">
                    <thead><tr><th>Account</th><th>Program</th><th className="right">Equity</th><th>Room before the floor</th></tr></thead>
                    <tbody>
                      {lv.near.map((a) => (
                        <tr key={a.id}>
                          <td><Link to={`/dashboard/accounts/${a.id}`}><b>{a.login}</b></Link><small className="cell-sub">{PHASE[a.phase] || a.phase} · {a.open} open</small></td>
                          <td>{a.program}<small className="cell-sub">{compactMoney(a.size)}</small></td>
                          <td className="right num">{money(a.equity)}</td>
                          <td><RoomMeter room={a.room} /><small className="cell-sub">{a.limit === 'daily' ? 'Daily loss floor' : 'Max loss floor'}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="dash-empty">No account is close to a loss limit right now.</p>}
            </Card>
          </div>
          <div className="ov-row r-2">
            <Card title="Risk flags" sub="Possible multi-accounting, hedging and one-trade profits" action={<Link className="icon-toggle" to="/dashboard/risk">See all</Link>}>
              {d.flags.total ? (
                <ul className="flag-mini">
                  {d.flags.top.map((f, i) => (
                    <li key={i}>
                      <span className={`feed-icon ${f.severity === 'high' ? 't-bad' : 't-attention'}`}><ShieldAlert size={14} aria-hidden="true" /></span>
                      <span><b>{f.name}</b>: {f.message.charAt(0).toLowerCase() + f.message.slice(1)}<small>{f.account_id ? <Link to={`/dashboard/accounts/${f.account_id}`}>Open the account</Link> : <Link to={`/dashboard/users/${f.user_id}`}>Open the trader</Link>}</small></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="dash-empty">No risk flags right now.</p>}
            </Card>
            <Card title="Open exposure" sub={`${count(lv.openPositions)} open position${lv.openPositions === 1 ? '' : 's'}, at live prices`}>
              <p className="exposure">{compactMoney(lv.exposure)}<span>total position size</span></p>
              <BarList rows={lv.bySymbol.map((x) => ({ label: x.symbol.replace('USDT', '/USDT'), value: x.notional, sub: `${x.positions} open · ${Math.round((x.long / (x.notional || 1)) * 100)}% long` }))} empty="No open positions" />
            </Card>
          </div>
        </div>

        <aside className="ov-rail" aria-label="Live activity">
          <div className="rail-head"><h2><span className="live-dot" aria-hidden="true" />Live activity</h2><span className="faint">Every 10 s</span></div>
          <Feed items={live?.activity || d.activity} />
        </aside>
      </div>
    </div>
  );
}
