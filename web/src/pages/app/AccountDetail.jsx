import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { useLiveAccount, useStatusEvents } from '../../lib/socket.js';
import { money, signedMoney, pct, price, qty, pair, phaseName, dateTime, date, plainPct, sizeLabel } from '../../lib/format.js';
import { Bar, Badge, Empty, Loading, Modal, StatusBadge, Stat, Field } from '../../components/ui.jsx';
import { BalanceChart, DailyPnlChart } from '../../components/Charts.jsx';
import { downloadCertificate } from '../../lib/certificate.js';

const lossTone = (used) => (used > 75 ? 'bad' : used > 45 ? 'warn' : '');
const PAYOUT_LABEL = { requested: 'Requested', approved: 'Approved', paid: 'Paid', rejected: 'Declined' };

function Objective({ state, title, desc, value, bar, tone }) {
  return (
    <div className="objective">
      <div className={`ic ${state}`} aria-label={state === 'ok' ? 'Met' : state === 'bad' ? 'Breached' : 'In progress'}>{state === 'ok' ? '✓' : state === 'bad' ? '✕' : '•'}</div>
      <div>
        <div className="title">{title}</div>
        <div className="desc">{desc}</div>
        {bar != null && <Bar value={bar} tone={tone} />}
      </div>
      <div className="val">{value}</div>
    </div>
  );
}

export function PayoutModal({ account, live, onClose, onDone }) {
  const { settings, user, toast } = useApp();
  const [wallet, setWallet] = useState(user?.payout_wallet || '');
  const [network, setNetwork] = useState(user?.payout_network || settings.payout_networks?.[0] || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const profit = (live?.balance ?? Number(account.balance)) - Number(account.account_size);
  const split = account.rules?.profit_split || 0;
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await post('/me/payouts', { account_id: account.id, wallet_address: wallet, network });
      toast('Payout requested. We’ll send it after review.', 'ok');
      onDone();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Request a payout" onClose={onClose}>
      <div className="ticket-row"><span>Profit on account</span><b>{money(profit)}</b></div>
      <div className="ticket-row"><span>Your share ({split}%)</span><b className="up">{money(Math.max(0, profit) * split / 100)}</b></div>
      <p className="hint" style={{ margin: '8px 0 16px' }}>Your balance resets to {money(account.account_size, 0)} when you request. If a payout is declined, the profit goes back to the account.</p>
      <form onSubmit={submit}>
        <Field label="Network">
          <select className="input" value={network} onChange={(e) => setNetwork(e.target.value)}>
            {(settings.payout_networks || []).map((n) => <option key={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Wallet address"><input className="input" required value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="Paste your wallet address" /></Field>
        {err && <p className="error-text" role="alert">{err}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Requesting…' : 'Request payout'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AccountDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast, user } = useApp();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => get(`/me/accounts/${id}`).then(setData).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const [live] = useLiveAccount(id);
  useStatusEvents(useCallback((d) => { if (Number(d.accountId) === Number(id)) load(); }, [id, load]));

  const balancePoints = useMemo(() => {
    if (!data) return [];
    const acc = data.account;
    const trades = data.trades.filter((t) => t.phase === acc.phase).slice().reverse();
    let bal = Number(acc.account_size);
    let lastT = Math.floor(new Date(acc.phase_started_at).getTime() / 1000);
    const pts = [{ time: lastT, value: bal }];
    for (const t of trades) {
      bal += Number(t.pnl) - Number(t.fees);
      let tt = Math.floor(new Date(t.closed_at).getTime() / 1000);
      if (tt <= lastT) tt = lastT + 1;
      lastT = tt;
      pts.push({ time: tt, value: Math.round(bal * 100) / 100 });
    }
    return pts;
  }, [data]);

  if (err) return <Empty title="Couldn’t load this account">{err}</Empty>;
  if (!data) return <Loading />;
  const acc = data.account;
  const v = live && live.id === acc.id ? live : data.live;
  const L = v.limits;
  const size = Number(acc.account_size);
  const equity = v.equity;
  const active = acc.status === 'active' && v.status !== 'failed';
  const todayPnl = equity - v.dayStartBalance;
  const totalPnl = equity - size;
  const dailyRoom = equity - L.dailyFloor;
  const maxRoom = equity - L.maxFloor;
  const s = data.stats;
  const isFunded = acc.phase === 'funded';

  async function payFee() {
    setBusy(true);
    try {
      const out = await post(`/me/accounts/${acc.id}/pass-fee`);
      if (out.redirect.startsWith('http')) window.location.href = out.redirect;
      else nav(out.redirect);
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  const eligible = data.payoutEligibleAt ? new Date(data.payoutEligibleAt) <= new Date() : false;

  return (
    <>
      <div className="page-title">
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <Badge tone="info">{phaseName(acc)}</Badge>
            <StatusBadge status={v.status === 'failed' ? 'failed' : acc.status} />
          </div>
          <h1>{sizeLabel(size)} {acc.program_name}</h1>
          <p>Account {acc.login}, opened {date(acc.created_at)}</p>
        </div>
        <div className="row">
          {active && <Link className="btn btn-primary" to={`/app/trade/${acc.id}`}>Open terminal</Link>}
          {active && isFunded && <button className="btn btn-ghost" disabled={!eligible || totalPnl <= 0 || v.positions.length > 0} onClick={() => setPayoutOpen(true)}>Request payout</button>}
          {isFunded && <button type="button" className="btn btn-quiet" onClick={() => downloadCertificate({
            kind: 'funded', name: user?.name || '', size: sizeLabel(size), program: acc.program_name, instant: acc.program_type === 'instant',
            date: date(acc.funded_at || acc.phase_started_at || acc.created_at), ref: acc.login,
          }, `my-block-trade-funded-${acc.login}.png`).catch(() => toast('Could not make the certificate', 'bad'))}>Funded certificate</button>}
        </div>
      </div>

      {acc.status === 'review' && <div className="callout ok"><div><b>You passed.</b> <span className="muted">We’re reviewing your trading before switching this account to funded. You’ll see it here as soon as it’s approved.</span></div></div>}
      {acc.status === 'awaiting_fee' && (
        <div className="callout warn">
          <div><b>You passed the evaluation.</b> <span className="muted">Pay the {money(data.passFee, 0)} activation fee to get your funded account.</span></div>
          <button className="btn btn-primary" disabled={busy} onClick={payFee}>Pay activation fee</button>
        </div>
      )}
      {(acc.status === 'failed' || v.status === 'failed') && (
        <div className="callout bad">
          <div><b>This account has stopped trading.</b> <span className="muted">{acc.fail_reason}</span></div>
          <Link className="btn btn-ghost" to="/app/new">Start a new challenge</Link>
        </div>
      )}
      {active && isFunded && !eligible && data.payoutEligibleAt && (
        <div className="callout"><div><b>Next payout window opens {date(data.payoutEligibleAt)}.</b> <span className="muted">Close all positions before you request.</span></div></div>
      )}

      <div className="grid g4 mt">
        <Stat label="Balance" value={money(v.balance)} sub={`Started at ${money(size, 0)}`} />
        <Stat label="Equity" value={money(equity)} sub={v.positions.length ? `${v.positions.length} open position${v.positions.length > 1 ? 's' : ''}` : 'No open positions'} />
        <Stat label="Today" value={signedMoney(todayPnl)} tone={todayPnl >= 0 ? 'up' : 'down'} sub={`Day started at ${money(v.dayStartBalance)}`} />
        <Stat label="Total P/L" value={signedMoney(totalPnl)} tone={totalPnl >= 0 ? 'up' : 'down'} sub={pct((totalPnl / size) * 100)} />
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <div className="panel-head"><h2>{isFunded ? 'Rules' : 'Objectives'}</h2><span className="muted" style={{ fontSize: '.85rem' }}>{L.phaseName}</span></div>
          {!isFunded && L.targetBalance && (
            <Objective
              state={v.balance >= L.targetBalance ? 'ok' : 'pending'}
              title={`Profit target +${plainPct(L.profit_target)}`}
              desc={`Close trades with a balance of ${money(L.targetBalance)} or more`}
              value={v.balance >= L.targetBalance ? 'Reached' : `${money(L.targetBalance - v.balance)} to go`}
              bar={Math.max(0, ((v.balance - size) / (L.targetBalance - size)) * 100)}
              tone="ok"
            />
          )}
          <Objective
            state={acc.status === 'failed' && /Daily/.test(acc.fail_reason || '') ? 'bad' : 'ok'}
            title={`Daily loss limit −${plainPct(L.daily_loss)}`}
            desc={`Equity must stay above ${money(L.dailyFloor)} today`}
            value={`${money(Math.max(0, dailyRoom))} left`}
            bar={Math.max(0, 100 - (dailyRoom / L.dailyAmt) * 100)}
            tone={lossTone(100 - (dailyRoom / L.dailyAmt) * 100)}
          />
          <Objective
            state={acc.status === 'failed' && /Maximum/.test(acc.fail_reason || '') ? 'bad' : 'ok'}
            title={`Max loss −${plainPct(L.max_loss)}${L.drawdown === 'trailing' ? ' (trailing)' : ''}`}
            desc={`Equity must stay above ${money(L.maxFloor)}`}
            value={`${money(Math.max(0, maxRoom))} left`}
            bar={Math.max(0, 100 - (maxRoom / L.maxAmt) * 100)}
            tone={lossTone(100 - (maxRoom / L.maxAmt) * 100)}
          />
          {!isFunded && L.min_days > 0 && (
            <Objective
              state={v.tradingDays >= L.min_days ? 'ok' : 'pending'}
              title={`Minimum ${L.min_days} trading days`}
              desc="A day counts when you open at least one trade"
              value={`${v.tradingDays} of ${L.min_days}`}
              bar={(v.tradingDays / L.min_days) * 100}
              tone="ok"
            />
          )}
          {isFunded && (
            <Objective state="ok" title={`Profit split ${acc.rules?.profit_split}%`} desc="Your share of profit when you request a payout" value={totalPnl > 0 ? money(totalPnl * (acc.rules?.profit_split || 0) / 100) : money(0)} />
          )}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Balance</h2><span className="muted" style={{ fontSize: '.85rem' }}>{L.phaseName}</span></div>
          {balancePoints.length > 1 ? <BalanceChart points={balancePoints} /> : <Empty title="No closed trades yet">Your balance curve appears after your first closed trade.</Empty>}
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <div className="panel-head"><h2>Trading stats</h2><span className="muted" style={{ fontSize: '.85rem' }}>{L.phaseName}</span></div>
          <div className="panel-pad">
            {[
              ['Closed trades', s.trades],
              ['Win rate', s.trades ? `${s.winRate.toFixed(1)}%` : '—'],
              ['Profit factor', s.trades ? (Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞') : '—'],
              ['Average win', s.wins ? money(s.avgWin) : '—'],
              ['Average loss', s.losses ? money(s.avgLoss) : '—'],
              ['Best trade', s.trades ? signedMoney(s.best) : '—'],
              ['Worst trade', s.trades ? signedMoney(s.worst) : '—'],
              ['Fees paid', money(s.fees)],
              ['Trading days', v.tradingDays],
            ].map(([k, val]) => <div key={k} className="ticket-row" style={{ fontSize: '.9rem', padding: '6px 0' }}><span>{k}</span><b>{val}</b></div>)}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Daily P/L</h2></div>
          {s.daily.length ? <DailyPnlChart days={s.daily} /> : <Empty title="Nothing yet">Each trading day shows up here.</Empty>}
        </div>
      </div>

      <div className="panel mt">
        <div className="panel-head"><h2>Trade history</h2><span className="muted" style={{ fontSize: '.85rem' }}>{data.trades.length} trades, all phases</span></div>
        {data.trades.length ? (
          <div className="table-scroll" style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Closed</th><th>Phase</th><th>Pair</th><th>Side</th><th className="right">Qty</th><th className="right">Entry</th><th className="right">Exit</th><th className="right">Fees</th><th className="right">Net P/L</th><th>Reason</th></tr></thead>
              <tbody>
                {data.trades.map((t) => {
                  const net = Number(t.pnl) - Number(t.fees);
                  return (
                    <tr key={t.id}>
                      <td className="nowrap">{dateTime(t.closed_at)}</td>
                      <td className="muted">{t.phase === 'funded' ? 'Funded' : t.phase === 'phase2' ? 'Phase 2' : 'Phase 1'}</td>
                      <td><b>{pair(t.symbol)}</b></td>
                      <td className={t.side === 'long' ? 'up' : 'down'}>{t.side === 'long' ? 'Long' : 'Short'} {t.leverage}x</td>
                      <td className="right">{qty(t.qty)}</td>
                      <td className="right">{price(t.entry_price)}</td>
                      <td className="right">{price(t.close_price)}</td>
                      <td className="right muted">{money(t.fees)}</td>
                      <td className={`right ${net >= 0 ? 'up' : 'down'}`}><b>{signedMoney(net)}</b></td>
                      <td className="muted">{{ manual: 'Closed', sl: 'Stop loss', tp: 'Take profit', breach: 'Limit breached', admin: 'Admin' }[t.close_reason] || t.close_reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty title="No trades yet">{active ? <>Open the <Link to={`/app/trade/${acc.id}`}>terminal</Link> to place your first trade.</> : null}</Empty>}
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <div className="panel-head"><h2>Activity</h2></div>
          <div className="panel-pad" style={{ display: 'grid', gap: 12 }}>
            {data.events.map((e, i) => (
              <div key={i} className="spread" style={{ alignItems: 'flex-start', fontSize: '.9rem' }}>
                <span>{e.message}</span>
                <span className="faint nowrap">{dateTime(e.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Payouts</h2></div>
          {data.payouts.length ? (
            <table className="table">
              <thead><tr><th>Requested</th><th className="right">Amount</th><th>Status</th></tr></thead>
              <tbody>{data.payouts.map((p) => <tr key={p.id}><td>{date(p.created_at)}</td><td className="right">{money(p.amount)}</td><td><Badge tone={p.status === 'paid' ? 'ok' : p.status === 'rejected' ? 'bad' : 'warn'}>{PAYOUT_LABEL[p.status]}</Badge></td></tr>)}</tbody>
            </table>
          ) : <Empty title="No payouts yet">{isFunded ? 'Request one once the payout window opens.' : 'Payouts start once the account is funded.'}</Empty>}
        </div>
      </div>

      {payoutOpen && <PayoutModal account={acc} live={v} onClose={() => setPayoutOpen(false)} onDone={() => { setPayoutOpen(false); load(); }} />}
    </>
  );
}
