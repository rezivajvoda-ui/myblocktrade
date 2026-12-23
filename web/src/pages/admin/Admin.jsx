import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, post, put, patch } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { useLiveAccount } from '../../lib/socket.js';
import { money, signedMoney, date, dateTime, sizeLabel, pair, price, qty, phaseName, TYPE_LABEL, PHASE_LABEL } from '../../lib/format.js';
import { Badge, Empty, Field, Loading, Modal, Stat, StatusBadge } from '../../components/ui.jsx';
import { FlagList, ExportButton } from '../dashboard/Pages.jsx';

const useLoad = (path) => {
  const [data, setData] = useState(null);
  const load = useCallback(() => get(path).then(setData).catch((e) => setData({ error: e.message })), [path]);
  useEffect(() => { load(); }, [load]);
  return [data, load];
};

// ---------------- accounts ----------------
const ACC_FILTERS = [['', 'All'], ['review', 'Under review'], ['active', 'Active'], ['awaiting_fee', 'Fee due'], ['failed', 'Failed']];

function GrantModal({ onClose, onDone }) {
  const { programs, toast } = useApp();
  const [form, setForm] = useState({ email: '', program_id: programs?.[0]?.id || '', size: programs?.[0]?.sizes?.[0]?.size || '' });
  const program = programs?.find((p) => p.id === Number(form.program_id));
  async function submit(e) {
    e.preventDefault();
    try { await post('/admin/accounts/grant', form); toast('Free account created', 'ok'); onDone(); } catch (e2) { toast(e2.message, 'bad'); }
  }
  return (
    <Modal title="Give a free account" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Trader email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Program">
          <select className="input" value={form.program_id} onChange={(e) => { const p = programs.find((x) => x.id === Number(e.target.value)); setForm({ ...form, program_id: e.target.value, size: p?.sizes?.[0]?.size }); }}>
            {programs?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Account size">
          <select className="input" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })}>
            {program?.sizes.map((s) => <option key={s.size} value={s.size}>{money(s.size, 0)}</option>)}
          </select>
        </Field>
        <p className="hint">For giveaways, competitions and compensation. No payment and no affiliate commission.</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary">Create account</button></div>
      </form>
    </Modal>
  );
}

export function AdminAccounts() {
  const canEdit = !!useApp().user?.can_edit;
  const initial = new URLSearchParams(window.location.search).get('status') || '';
  const [status, setStatus] = useState(initial);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(null);
  const [grant, setGrant] = useState(false);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(search ? { search } : {}) });
    get(`/admin/accounts?${qs}`).then((d) => setRows(d.accounts)).catch(() => setRows([]));
  }, [status, search]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  return (
    <>
      <div className="page-title"><div><h1>Accounts</h1><p>Every challenge and funded account.</p></div><div className="row"><ExportButton kind="accounts" />{canEdit && <button className="btn btn-primary" onClick={() => setGrant(true)}>Give a free account</button>}</div></div>
      <div className="spread" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <div className="seg">{ACC_FILTERS.map(([k, l]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}</div>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search login, email or name" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="panel">
        {!rows ? <Loading /> : rows.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Account</th><th>Trader</th><th>Program</th><th>Stage</th><th>Status</th><th className="right">Equity</th><th className="right">P/L</th><th className="right">Days</th><th>Updated</th></tr></thead>
              <tbody>{rows.map((a) => {
                const pl = Number(a.equity) - Number(a.account_size);
                return (
                  <tr key={a.id}>
                    <td><Link to={`/dashboard/accounts/${a.id}`}><b>{a.login}</b></Link></td>
                    <td>{a.user_name}<div className="faint" style={{ fontSize: '.78rem' }}>{a.email}</div></td>
                    <td>{sizeLabel(Number(a.account_size))} {TYPE_LABEL[a.program_type]}</td>
                    <td>{phaseName(a)}</td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="right">{money(a.equity)}</td>
                    <td className={`right ${pl >= 0 ? 'up' : 'down'}`}>{signedMoney(pl)}</td>
                    <td className="right">{a.trading_days}</td>
                    <td className="nowrap muted">{dateTime(a.updated_at)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <Empty title="No accounts match" />}
      </div>
      {grant && <GrantModal onClose={() => setGrant(false)} onDone={() => { setGrant(false); load(); }} />}
    </>
  );
}

export function AdminAccountDetail() {
  const canEdit = !!useApp().user?.can_edit;
  const { id } = useParams();
  const { toast } = useApp();
  const [d, load] = useLoad(`/admin/accounts/${id}`);
  const [live] = useLiveAccount(id);
  const [failOpen, setFailOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [toolOpen, setToolOpen] = useState(null);
  const [toolText, setToolText] = useState('');
  const [toolAmount, setToolAmount] = useState('');
  if (!d) return <Loading />;
  if (d.error) return <Empty title="Not found">{d.error}</Empty>;
  const a = d.account;
  const v = live && live.id === a.id ? live : d.live;
  const pl = v.equity - Number(a.account_size);

  async function approve() {
    try { await post(`/admin/accounts/${a.id}/approve`); toast('Account funded', 'ok'); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  async function fail(e) {
    e.preventDefault();
    try { await post(`/admin/accounts/${a.id}/fail`, { reason }); toast('Account closed', 'ok'); setFailOpen(false); load(); } catch (e2) { toast(e2.message, 'bad'); }
  }
  async function addNote(e) {
    e.preventDefault();
    try { await post(`/admin/accounts/${a.id}/note`, { message: note }); setNote(''); load(); } catch (e2) { toast(e2.message, 'bad'); }
  }
  const wins = d.trades.filter((t) => Number(t.pnl) - Number(t.fees) > 0).length;
  async function tool(kind) {
    try {
      if (kind === 'retry') { await post(`/admin/accounts/${a.id}/retry`); toast('Free retry given: the trader has a new account', 'ok'); }
      if (kind === 'reset') { await post(`/admin/accounts/${a.id}/reset`, { reason: toolText }); toast('Account reset to its starting balance', 'ok'); }
      if (kind === 'adjust') { await post(`/admin/accounts/${a.id}/adjust`, { amount: toolAmount, reason: toolText }); toast('Balance changed', 'ok'); }
      setToolOpen(null); setToolText(''); setToolAmount(''); load();
    } catch (e) { toast(e.message, 'bad'); }
  }

  return (
    <>
      <div className="page-title">
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}><Badge tone="info">{phaseName(a)}</Badge><StatusBadge status={a.status} /></div>
          <h1>{a.login}</h1>
          <p><Link to={`/dashboard/users/${a.user_id}`}>{a.user_name}</Link> ({a.email}{a.country ? `, ${a.country}` : ''}), {sizeLabel(Number(a.account_size))} {a.program_name}, opened {date(a.created_at)}</p>
        </div>
        <div className="row">
          {canEdit && a.status === 'review' && <button className="btn btn-primary" onClick={approve}>Approve and fund</button>}
          {canEdit && <button className="btn btn-ghost" onClick={() => setToolOpen('retry')}>Free retry</button>}
          {canEdit && <button className="btn btn-ghost" onClick={() => setToolOpen('reset')}>Reset</button>}
          {canEdit && a.status === 'active' && <button className="btn btn-ghost" onClick={() => setToolOpen('adjust')}>Adjust balance</button>}
          {canEdit && a.status !== 'failed' && <button className="btn btn-danger" onClick={() => setFailOpen(true)}>Close account</button>}
        </div>
      </div>
      <FlagList flags={d.flags} />
      {toolOpen && (
        <Modal title={{ retry: 'Give a free retry', reset: 'Reset this account', adjust: 'Adjust the balance' }[toolOpen]} onClose={() => setToolOpen(null)}>
          <form onSubmit={(e) => { e.preventDefault(); tool(toolOpen); }}>
            {toolOpen === 'retry' && <p className="muted" style={{ marginTop: 0 }}>{a.user_name} gets a new {a.program_name} {sizeLabel(Number(a.account_size))} account for free. This account stays as it is.</p>}
            {toolOpen === 'reset' && <>
              <p className="muted" style={{ marginTop: 0 }}>The balance goes back to {money(a.account_size)}, trading days start from zero, and the account can trade again in the same phase{a.status === 'failed' ? ', even though it failed' : ''}. Open positions must be closed first.</p>
              <Field label="Reason (optional)"><input className="input" value={toolText} onChange={(e) => setToolText(e.target.value)} /></Field>
            </>}
            {toolOpen === 'adjust' && <>
              <p className="muted" style={{ marginTop: 0 }}>Add money (for example 250) or take it away (for example −100). The daily loss floor moves with it.</p>
              <Field label="Amount in USD"><input className="input" type="number" step="0.01" required value={toolAmount} onChange={(e) => setToolAmount(e.target.value)} /></Field>
              <Field label="Reason" hint="Shown in the account’s activity and the activity log"><input className="input" required value={toolText} onChange={(e) => setToolText(e.target.value)} /></Field>
            </>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setToolOpen(null)}>Cancel</button>
              <button className="btn btn-primary">{{ retry: 'Give free retry', reset: 'Reset account', adjust: 'Change balance' }[toolOpen]}</button>
            </div>
          </form>
        </Modal>
      )}
      {a.fail_reason && <div className="callout bad" style={{ marginBottom: 16 }}><div><b>Failed:</b> {a.fail_reason}</div></div>}
      <div className="grid g4">
        <Stat label="Balance" value={money(v.balance)} />
        <Stat label="Equity" value={money(v.equity)} sub={`${v.positions.length} open positions`} />
        <Stat label="P/L" value={signedMoney(pl)} tone={pl >= 0 ? 'up' : 'down'} />
        <Stat label="Closed trades" value={d.trades.length} sub={d.trades.length ? `${Math.round((wins / d.trades.length) * 100)}% winners` : ''} />
      </div>
      {v.positions.length > 0 && (
        <div className="panel mt">
          <div className="panel-head"><h2>Open positions</h2></div>
          <table className="table"><thead><tr><th>Pair</th><th>Side</th><th className="right">Qty</th><th className="right">Entry</th><th className="right">Mark</th><th className="right">P/L</th></tr></thead>
            <tbody>{v.positions.map((p) => <tr key={p.id}><td>{pair(p.symbol)}</td><td className={p.side === 'long' ? 'up' : 'down'}>{p.side} {p.leverage}x</td><td className="right">{qty(p.qty)}</td><td className="right">{price(p.entry_price)}</td><td className="right">{price(p.mark)}</td><td className={`right ${p.pnl >= 0 ? 'up' : 'down'}`}>{signedMoney(p.pnl)}</td></tr>)}</tbody></table>
        </div>
      )}
      <div className="grid g2 mt">
        <div className="panel">
          <div className="panel-head"><h2>Activity</h2></div>
          <div className="panel-pad" style={{ display: 'grid', gap: 10 }}>
            {d.events.map((e) => <div key={e.id} className="spread" style={{ alignItems: 'flex-start', fontSize: '.88rem' }}><span>{e.type === 'admin_note' ? <b>Note: </b> : null}{e.message}</span><span className="faint nowrap">{dateTime(e.created_at)}</span></div>)}
            {canEdit && <form className="row" onSubmit={addNote} style={{ flexWrap: 'nowrap', marginTop: 8 }}>
              <input className="input" placeholder="Add an internal note" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn btn-ghost" disabled={!note}>Add</button>
            </form>}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Rules at purchase</h2></div>
          <div className="panel-pad">
            {(a.rules.phases || []).map((p, i) => <div key={i} className="ticket-row" style={{ fontSize: '.88rem' }}><span>{p.name}</span><b>target {p.profit_target}%, daily {p.daily_loss}%, max {p.max_loss}%, min {p.min_days} days</b></div>)}
            <div className="ticket-row" style={{ fontSize: '.88rem' }}><span>Funded</span><b>daily {a.rules.funded?.daily_loss}%, max {a.rules.funded?.max_loss}%</b></div>
            <div className="ticket-row" style={{ fontSize: '.88rem' }}><span>Drawdown</span><b>{a.rules.drawdown}</b></div>
            <div className="ticket-row" style={{ fontSize: '.88rem' }}><span>Leverage / split</span><b>1:{a.rules.max_leverage}, {a.rules.profit_split}%</b></div>
          </div>
        </div>
      </div>
      <div className="panel mt">
        <div className="panel-head"><h2>Trade history</h2></div>
        {d.trades.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table"><thead><tr><th>Opened</th><th>Closed</th><th>Stage</th><th>Pair</th><th>Side</th><th className="right">Notional</th><th className="right">Entry</th><th className="right">Exit</th><th className="right">Net</th><th>Reason</th></tr></thead>
              <tbody>{d.trades.map((t) => {
                const net = Number(t.pnl) - Number(t.fees);
                return <tr key={t.id}><td className="nowrap">{dateTime(t.opened_at)}</td><td className="nowrap">{dateTime(t.closed_at)}</td><td>{PHASE_LABEL[t.phase]}</td><td>{pair(t.symbol)}</td><td className={t.side === 'long' ? 'up' : 'down'}>{t.side} {t.leverage}x</td><td className="right">{money(Number(t.qty) * Number(t.entry_price))}</td><td className="right">{price(t.entry_price)}</td><td className="right">{price(t.close_price)}</td><td className={`right ${net >= 0 ? 'up' : 'down'}`}>{signedMoney(net)}</td><td className="muted">{t.close_reason}</td></tr>;
              })}</tbody></table>
          </div>
        ) : <Empty title="No trades" />}
      </div>
      {failOpen && (
        <Modal title="Close this account" onClose={() => setFailOpen(false)}>
          <form onSubmit={fail}>
            <p className="muted">All open positions close at market and the account is marked failed. The trader sees the reason.</p>
            <Field label="Reason"><input className="input" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Prohibited trading practice" /></Field>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn btn-ghost" onClick={() => setFailOpen(false)}>Cancel</button><button className="btn btn-danger">Close account</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ---------------- payouts ----------------
export function AdminPayouts() {
  const canEdit = !!useApp().user?.can_edit;
  const { toast } = useApp();
  const [d, load] = useLoad('/admin/payouts');
  const [act, setAct] = useState(null); // { payout, kind }
  const [text, setText] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  if (!d) return <Loading />;
  const open = (d.payouts || []).filter((p) => p.status === 'requested' || p.status === 'approved');
  const picked = open.filter((p) => sel.has(p.id));
  const toggle = (id) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = open.length > 0 && picked.length === open.length;
  async function approveMany() {
    setBusy(true);
    let ok = 0;
    for (const p of picked.filter((x) => x.status === 'requested')) {
      try { await post(`/admin/payouts/${p.id}/approve`); ok++; } catch (e) { toast(`#${p.id}: ${e.message}`, 'bad'); }
    }
    setBusy(false); setSel(new Set()); toast(`${ok} payout${ok === 1 ? '' : 's'} approved`, 'ok'); load();
  }
  function copyWallets() {
    const lines = ['wallet,network,amount,trader,account', ...picked.map((p) => [p.wallet_address, p.network, Number(p.amount).toFixed(2), p.email, p.login].join(','))];
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast(`${picked.length} wallet${picked.length === 1 ? '' : 's'} copied`, 'ok'), () => toast('Couldn’t copy', 'bad'));
  }
  async function approve(p) {
    try { await post(`/admin/payouts/${p.id}/approve`); toast('Approved', 'ok'); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  async function submit(e) {
    e.preventDefault();
    try {
      if (act.kind === 'paid') await post(`/admin/payouts/${act.payout.id}/paid`, { tx_hash: text });
      else await post(`/admin/payouts/${act.payout.id}/reject`, { note: text });
      toast(act.kind === 'paid' ? 'Marked as paid' : 'Payout declined and profit returned', 'ok');
      setAct(null); setText(''); load();
    } catch (e2) { toast(e2.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Payouts</h1><p>Send the amount to the trader’s wallet, then mark it paid with the transaction hash.</p></div><ExportButton kind="payouts" /></div>
      {picked.length > 0 && (
        <div className="bulkbar" role="region" aria-label="Selected payouts">
          <span><b>{picked.length}</b> selected · {money(picked.reduce((s2, p) => s2 + Number(p.amount), 0))} to send</span>
          <div className="row">
            {canEdit && picked.some((p) => p.status === 'requested') && <button className="btn btn-primary btn-sm" disabled={busy} onClick={approveMany}>{busy ? 'Approving…' : 'Approve selected'}</button>}
            <button className="btn btn-ghost btn-sm" onClick={copyWallets}>Copy wallets</button>
            <button className="btn btn-quiet btn-sm" onClick={() => setSel(new Set())}>Clear</button>
          </div>
        </div>
      )}
      <div className="panel">
        {d.payouts?.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th><input type="checkbox" aria-label="Select all open payouts" checked={allOn} disabled={!open.length} onChange={() => setSel(allOn ? new Set() : new Set(open.map((p) => p.id)))} /></th><th>Requested</th><th>Trader</th><th>Account</th><th className="right">Profit</th><th className="right">Send</th><th>Wallet</th><th>Status</th><th /></tr></thead>
              <tbody>{d.payouts.map((p) => (
                <tr key={p.id} className={sel.has(p.id) ? 'row-on' : ''}>
                  <td>{(p.status === 'requested' || p.status === 'approved') && <input type="checkbox" aria-label={`Select payout ${p.id}`} checked={sel.has(p.id)} onChange={() => toggle(p.id)} />}</td>
                  <td className="nowrap">{dateTime(p.created_at)}</td>
                  <td><Link to={`/dashboard/users/${p.user_id}`}>{p.user_name}</Link><div className="faint" style={{ fontSize: '.78rem' }}>{p.email}</div>
                    {p.flags?.length > 0 && <div className="risk-chip" title={p.flags.join('\n')}><span aria-hidden="true">⚑</span> {p.flags.length} risk flag{p.flags.length === 1 ? '' : 's'}</div>}</td>
                  <td><Link to={`/dashboard/accounts/${p.account_id}`}>{p.login}</Link></td>
                  <td className="right">{money(p.gross_profit)}</td>
                  <td className="right"><b>{money(p.amount)}</b></td>
                  <td style={{ maxWidth: 240 }}><div>{p.network}</div><div className="faint" style={{ fontSize: '.78rem', wordBreak: 'break-all' }}>{p.wallet_address}</div></td>
                  <td><Badge tone={{ requested: 'warn', approved: 'info', paid: 'ok', rejected: 'bad' }[p.status]}>{{ requested: 'Requested', approved: 'Approved', paid: 'Paid', rejected: 'Declined' }[p.status]}</Badge>{p.tx_hash && <div className="faint" style={{ fontSize: '.75rem', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.tx_hash}</div>}</td>
                  <td className="right nowrap">
                    {canEdit && p.status === 'requested' && <button className="btn btn-ghost btn-sm" onClick={() => approve(p)}>Approve</button>}{' '}
                    {canEdit && (p.status === 'requested' || p.status === 'approved') && <button className="btn btn-primary btn-sm" onClick={() => { setAct({ payout: p, kind: 'paid' }); setText(''); }}>Mark paid</button>}{' '}
                    {canEdit && (p.status === 'requested' || p.status === 'approved') && <button className="btn btn-danger btn-sm" onClick={() => { setAct({ payout: p, kind: 'reject' }); setText(''); }}>Decline</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="No payout requests yet" />}
      </div>
      {act && (
        <Modal title={act.kind === 'paid' ? `Mark ${money(act.payout.amount)} as paid` : 'Decline payout'} onClose={() => setAct(null)}>
          <form onSubmit={submit}>
            {act.kind === 'paid'
              ? <Field label="Transaction hash" hint={`Sent to ${act.payout.network} ${act.payout.wallet_address}`}><input className="input" required value={text} onChange={(e) => setText(e.target.value)} /></Field>
              : <Field label="Reason shown to the trader" hint="The profit goes back to the trader’s account balance."><input className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>}
            <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn btn-ghost" onClick={() => setAct(null)}>Cancel</button><button className={`btn ${act.kind === 'paid' ? 'btn-primary' : 'btn-danger'}`}>{act.kind === 'paid' ? 'Mark paid' : 'Decline payout'}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ---------------- orders ----------------
export function AdminOrders() {
  const canEdit = !!useApp().user?.can_edit;
  const { toast } = useApp();
  const [status, setStatus] = useState('');
  const [d, setD] = useState(null);
  const load = useCallback(() => get(`/admin/orders${status ? `?status=${status}` : ''}`).then(setD).catch(() => setD({ orders: [] })), [status]);
  useEffect(() => { load(); }, [load]);
  async function markPaid(o) {
    try { await post(`/admin/orders/${o.id}/mark-paid`); toast(`Order #${o.id} marked paid`, 'ok'); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  async function cancel(o) {
    try { await post(`/admin/orders/${o.id}/cancel`); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Orders</h1><p>Use “Mark paid” only when you’ve confirmed the payment yourself.</p></div><ExportButton kind="orders" /></div>
      <div className="seg" style={{ marginBottom: 14 }}>{[['', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['expired', 'Expired']].map(([k, l]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}</div>
      <div className="panel">
        {!d ? <Loading /> : d.orders.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Order</th><th>Date</th><th>Trader</th><th>Item</th><th className="right">Amount</th><th>Coupon</th><th>Via</th><th>Status</th><th /></tr></thead>
              <tbody>{d.orders.map((o) => (
                <tr key={o.id}>
                  <td>#{o.id}</td>
                  <td className="nowrap">{dateTime(o.created_at)}</td>
                  <td>{o.user_name}<div className="faint" style={{ fontSize: '.78rem' }}>{o.email}</div></td>
                  <td>{o.kind === 'pass_fee' ? 'Activation fee' : o.kind === 'grant' ? 'Free account' : o.program_name} {sizeLabel(Number(o.account_size))}</td>
                  <td className="right">{money(o.amount)}</td>
                  <td>{o.coupon_code || '—'}</td>
                  <td className="muted">{o.provider}{o.pay_currency ? `, ${o.pay_currency}` : ''}</td>
                  <td><Badge tone={{ paid: 'ok', pending: 'warn', expired: 'bad', failed: 'bad' }[o.status]}>{{ paid: 'Paid', pending: 'Pending', expired: 'Expired', failed: 'Failed', cancelled: 'Cancelled' }[o.status]}</Badge></td>
                  <td className="right nowrap">{canEdit && o.status === 'pending' && <><button className="btn btn-ghost btn-sm" onClick={() => markPaid(o)}>Mark paid</button> <button className="btn btn-quiet btn-sm" onClick={() => cancel(o)}>Cancel</button></>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="No orders" />}
      </div>
    </>
  );
}

// ---------------- programs ----------------
const BLANK_PROGRAM = {
  name: '', slug: '', type: 'one_step', tagline: '', description: '', active: true, sort_order: 10,
  rules: { phases: [{ name: 'Evaluation', profit_target: 10, daily_loss: 4, max_loss: 6, min_days: 0 }], funded: { daily_loss: 4, max_loss: 6 }, drawdown: 'static', max_leverage: 50, profit_split: 80 },
  sizes: [{ size: 10000, price: 99 }],
};
const PHASES_FOR = { one_step: 1, two_step: 2, instant: 0, pay_after_pass: 1 };

function ProgramEditor({ initial, onClose, onSaved }) {
  const { toast, setPrograms } = useApp();
  const [p, setP] = useState(() => JSON.parse(JSON.stringify(initial)));
  const set = (patchObj) => setP((x) => ({ ...x, ...patchObj }));
  const setRule = (k, v) => setP((x) => ({ ...x, rules: { ...x.rules, [k]: v } }));
  function setType(type) {
    const n = PHASES_FOR[type];
    const phases = [...(p.rules.phases || [])];
    while (phases.length < n) phases.push({ name: `Phase ${phases.length + 1}`, profit_target: 5, daily_loss: 5, max_loss: 10, min_days: 0 });
    phases.length = n;
    if (n === 1) phases[0].name = phases[0].name || 'Evaluation';
    setP((x) => ({ ...x, type, rules: { ...x.rules, phases } }));
  }
  const setPhase = (i, k, v) => setP((x) => ({ ...x, rules: { ...x.rules, phases: x.rules.phases.map((ph, j) => (j === i ? { ...ph, [k]: v } : ph)) } }));
  const setSize = (i, k, v) => setP((x) => ({ ...x, sizes: x.sizes.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
  async function save() {
    try {
      const out = p.id ? await put(`/admin/programs/${p.id}`, p) : await post('/admin/programs', p);
      toast(out.note || 'Program saved', 'ok');
      get('/public/programs').then((d) => setPrograms(d.programs));
      onSaved();
    } catch (e) { toast(e.message, 'bad'); }
  }
  const num = (v) => (v === '' ? '' : Number(v));
  return (
    <Modal title={p.id ? `Edit ${initial.name}` : 'New program'} onClose={onClose}>
      <div className="grid g2" style={{ gap: 10 }}>
        <Field label="Name"><input className="input" value={p.name} onChange={(e) => set({ name: e.target.value, slug: p.id ? p.slug : e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-') })} /></Field>
        <Field label="Type">
          <select className="input" value={p.type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Tagline"><input className="input" value={p.tagline || ''} onChange={(e) => set({ tagline: e.target.value })} /></Field>
      <Field label="Description"><textarea className="input" rows={2} value={p.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
      {p.rules.phases.map((ph, i) => (
        <fieldset key={i} className="panel panel-pad" style={{ margin: '0 0 12px', padding: 12 }}>
          <legend className="muted" style={{ fontSize: '.85rem', padding: '0 6px' }}>Evaluation phase {i + 1}</legend>
          <div className="grid g3" style={{ gap: 8, gridTemplateColumns: '1.3fr 1fr 1fr' }}>
            <Field label="Name"><input className="input" value={ph.name} onChange={(e) => setPhase(i, 'name', e.target.value)} /></Field>
            <Field label="Target %"><input className="input" type="number" step="0.1" value={ph.profit_target} onChange={(e) => setPhase(i, 'profit_target', num(e.target.value))} /></Field>
            <Field label="Min days"><input className="input" type="number" value={ph.min_days} onChange={(e) => setPhase(i, 'min_days', num(e.target.value))} /></Field>
            <span />
            <Field label="Daily loss %"><input className="input" type="number" step="0.1" value={ph.daily_loss} onChange={(e) => setPhase(i, 'daily_loss', num(e.target.value))} /></Field>
            <Field label="Max loss %"><input className="input" type="number" step="0.1" value={ph.max_loss} onChange={(e) => setPhase(i, 'max_loss', num(e.target.value))} /></Field>
          </div>
        </fieldset>
      ))}
      <div className="grid g2" style={{ gap: 10 }}>
        <Field label="Funded daily loss %"><input className="input" type="number" step="0.1" value={p.rules.funded.daily_loss} onChange={(e) => setRule('funded', { ...p.rules.funded, daily_loss: num(e.target.value) })} /></Field>
        <Field label="Funded max loss %"><input className="input" type="number" step="0.1" value={p.rules.funded.max_loss} onChange={(e) => setRule('funded', { ...p.rules.funded, max_loss: num(e.target.value) })} /></Field>
        <Field label="Max loss type">
          <select className="input" value={p.rules.drawdown} onChange={(e) => setRule('drawdown', e.target.value)}><option value="static">Static</option><option value="trailing">Trailing</option></select>
        </Field>
        <Field label="Max leverage"><input className="input" type="number" value={p.rules.max_leverage} onChange={(e) => setRule('max_leverage', num(e.target.value))} /></Field>
        <Field label="Profit split %"><input className="input" type="number" value={p.rules.profit_split} onChange={(e) => setRule('profit_split', num(e.target.value))} /></Field>
        <Field label="Sort order"><input className="input" type="number" value={p.sort_order} onChange={(e) => set({ sort_order: num(e.target.value) })} /></Field>
      </div>
      <div className="field"><span>Sizes and prices (USD)</span>
        {p.sizes.map((s, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input" type="number" aria-label="Account size" value={s.size} onChange={(e) => setSize(i, 'size', num(e.target.value))} />
            <input className="input" type="number" aria-label="Price" value={s.price} onChange={(e) => setSize(i, 'price', num(e.target.value))} />
            {p.type === 'pay_after_pass' && <input className="input" type="number" aria-label="Activation fee" placeholder="Activation fee" value={s.pass_fee || ''} onChange={(e) => setSize(i, 'pass_fee', num(e.target.value))} />}
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => set({ sizes: p.sizes.filter((_, j) => j !== i) })} aria-label="Remove size">✕</button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => set({ sizes: [...p.sizes, { size: '', price: '' }] })}>Add size</button>
        <small className="hint">Columns: account size, price{p.type === 'pay_after_pass' ? ', activation fee' : ''}.</small>
      </div>
      <label className="check" style={{ marginBottom: 16 }}><input type="checkbox" checked={p.active} onChange={(e) => set({ active: e.target.checked })} /> <span>Show on the website and allow purchases</span></label>
      <p className="hint">Changes apply to new purchases only. Existing accounts keep the rules they were bought with.</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save program</button></div>
    </Modal>
  );
}

export function AdminPrograms() {
  const canEdit = !!useApp().user?.can_edit;
  const [d, load] = useLoad('/admin/programs');
  const [edit, setEdit] = useState(null);
  if (!d) return <Loading />;
  return (
    <>
      <div className="page-title"><div><h1>Programs</h1><p>Rules, account sizes and prices shown on the website.</p></div>{canEdit && <button className="btn btn-primary" onClick={() => setEdit(BLANK_PROGRAM)}>New program</button>}</div>
      <div className="panel">
        <table className="table">
          <thead><tr><th>Program</th><th>Type</th><th>Phases</th><th>Funded</th><th>Sizes</th><th>Status</th><th /></tr></thead>
          <tbody>{d.programs.map((p) => (
            <tr key={p.id}>
              <td><b>{p.name}</b><div className="faint" style={{ fontSize: '.78rem' }}>{p.tagline}</div></td>
              <td>{TYPE_LABEL[p.type]}</td>
              <td className="muted" style={{ fontSize: '.82rem' }}>{p.rules.phases.length ? p.rules.phases.map((ph) => `${ph.profit_target}% / ${ph.daily_loss}% / ${ph.max_loss}%`).join(', then ') : 'None'}</td>
              <td className="muted" style={{ fontSize: '.82rem' }}>{p.rules.funded.daily_loss}% / {p.rules.funded.max_loss}% {p.rules.drawdown}, {p.rules.profit_split}% split, 1:{p.rules.max_leverage}</td>
              <td className="muted" style={{ fontSize: '.82rem' }}>{p.sizes.map((s) => `${sizeLabel(s.size)} ${money(s.price, 0)}`).join(', ')}</td>
              <td>{p.active ? <Badge tone="ok">Live</Badge> : <Badge>Hidden</Badge>}</td>
              <td className="right">{canEdit && <button className="btn btn-ghost btn-sm" onClick={() => setEdit(p)}>Edit</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="hint mt">Phases read as target / daily loss / max loss.</p>
      {edit && <ProgramEditor initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}

// ---------------- users ----------------
// shows a one-time link with a copy button
function LinkBox({ link, note }) {
  const { toast } = useApp();
  return (
    <div className="linkbox">
      <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="One-time link" />
      <button type="button" className="btn btn-primary btn-sm" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copied', 'ok'), () => toast('Select the link and copy it', 'bad'))}>Copy link</button>
      {note && <p className="faint" style={{ margin: '10px 0 0', fontSize: '.84rem' }}>{note}</p>}
    </div>
  );
}

function AddAdminModal({ onClose, onDone }) {
  const [form, setForm] = useState({ email: '', name: '', role: 'manager' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [out, setOut] = useState(null);
  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try { const r = await post('/admin/admins', form); setOut(r); onDone(); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Add a team member" onClose={onClose}>
      {!out ? (
        <form onSubmit={submit}>
          <fieldset className="role-pick">
            <legend>What can they do?</legend>
            <label className={form.role === 'manager' ? 'on' : ''}><input type="radio" name="role" value="manager" checked={form.role === 'manager'} onChange={() => setForm({ ...form, role: 'manager' })} />
              <span><b>Manager</b><span>View only. Sees accounts, payouts, ID checks and all the numbers, but not programs, coupons or settings.</span></span></label>
            <label className={form.role === 'admin' ? 'on' : ''}><input type="radio" name="role" value="admin" checked={form.role === 'admin'} onChange={() => setForm({ ...form, role: 'admin' })} />
              <span><b>Admin</b><span>View only. Sees every page, including programs, coupons and settings. Only you can make changes.</span></span></label>
          </fieldset>
          <Field label="Email"><input className="input" type="email" required autoFocus value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Name" hint="Only used if this email doesn’t have an account yet"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          {err && <p className="error-text" role="alert">{err}</p>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : `Add ${form.role}`}</button>
          </div>
        </form>
      ) : out.existing ? (
        <>
          <p><b>{out.user.email}</b> is now {out.user.role === 'manager' ? 'a manager' : 'an admin'}. They log in with their own password and open myblocktrade.com/dashboard.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <>
          <p>{out.user.role === 'manager' ? 'A manager' : 'An admin'} account for <b>{out.user.email}</b> is ready. Send them this link so they can choose their own password and get in.</p>
          <LinkBox link={out.link} note={`It works once and expires in ${out.expires}. Send it privately, for example by WhatsApp. Anyone with the link can set the password.`} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button className="btn btn-primary" onClick={onClose}>Done</button></div>
        </>
      )}
    </Modal>
  );
}

export function AdminUsers() {
  const { toast, user: me } = useApp();
  const canEdit = !!me?.can_edit;
  const [search, setSearch] = useState('');
  const [d, setD] = useState(null);
  const load = useCallback(() => get(`/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`).then(setD).catch(() => setD({ users: [] })), [search]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  async function update(u, body) {
    try { await patch(`/admin/users/${u.id}`, body); toast('User updated', 'ok'); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  const [adding, setAdding] = useState(false);
  const [reset, setReset] = useState(null);
  async function passwordLink(u) {
    try { const r = await post(`/admin/users/${u.id}/password-link`); setReset({ user: u, ...r }); } catch (e) { toast(e.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Users</h1></div>
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <input className="input" style={{ width: 260, flex: '0 1 260px' }} placeholder="Search name or email" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ExportButton kind="users" />
          {canEdit && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Add a team member</button>}
        </div>
      </div>
      {adding && <AddAdminModal onClose={() => setAdding(false)} onDone={load} />}
      {reset && (
        <Modal title="Password link" onClose={() => setReset(null)}>
          <p>Send this link to <b>{reset.user.email}</b>. It lets them choose a new password.</p>
          <LinkBox link={reset.link} note={`It works once and expires in ${reset.expires}. Making a new link cancels this one.`} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button className="btn btn-primary" onClick={() => setReset(null)}>Done</button></div>
        </Modal>
      )}
      <div className="panel">
        {!d ? <Loading /> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Name</th><th>Email</th><th>Country</th><th className="right">Accounts</th><th className="right">Spent</th><th>Referred by</th><th>Joined</th><th>Role</th><th /></tr></thead>
              <tbody>{d.users.map((u) => (
                <tr key={u.id}>
                  <td className="nowrap"><Link to={`/dashboard/users/${u.id}`}><b>{u.name}</b></Link>{u.status === 'banned' && <> <Badge tone="bad">Suspended</Badge></>}</td>
                  <td>{u.email}</td>
                  <td className="muted">{u.country || '—'}</td>
                  <td className="right">{u.accounts}</td>
                  <td className="right">{money(u.spent)}</td>
                  <td className="muted">{u.referred_by_email || '—'}</td>
                  <td className="nowrap">{date(u.created_at)}</td>
                  <td>{canEdit && u.id !== me.id ? (
                    <select className="input input-sm" style={{ width: 'auto' }} aria-label={`Role for ${u.name}`} value={u.role} onChange={(e) => update(u, { role: e.target.value })}>
                      <option value="trader">Trader</option><option value="manager">Manager</option><option value="admin">Admin</option>
                    </select>
                  ) : u.role === 'admin' ? <Badge tone="warn">Admin</Badge> : u.role === 'manager' ? <Badge tone="warn">Manager</Badge> : 'Trader'}</td>
                  <td className="right nowrap">
                    {u.id !== me.id && canEdit && <>
                      <button className="btn btn-quiet btn-sm" onClick={() => update(u, { status: u.status === 'banned' ? 'active' : 'banned' })}>{u.status === 'banned' ? 'Reactivate' : 'Suspend'}</button>
                      <button className="btn btn-quiet btn-sm" onClick={() => passwordLink(u)}>Password link</button>
                    </>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

// ---------------- coupons ----------------
export function AdminCoupons() {
  const canEdit = !!useApp().user?.can_edit;
  const { toast } = useApp();
  const [d, load] = useLoad('/admin/coupons');
  const [form, setForm] = useState({ code: '', percent_off: 20, max_uses: '', expires_at: '' });
  async function create(e) {
    e.preventDefault();
    try { await post('/admin/coupons', form); toast('Coupon created', 'ok'); setForm({ code: '', percent_off: 20, max_uses: '', expires_at: '' }); load(); } catch (e2) { toast(e2.message, 'bad'); }
  }
  async function toggle(c) {
    await patch(`/admin/coupons/${c.id}`, { active: !c.active }); load();
  }
  return (
    <>
      <div className="page-title"><div><h1>Coupons</h1><p>Discount codes for challenge purchases.</p></div></div>
      {canEdit && <form className="panel panel-pad" onSubmit={create}>
        <div className="grid g4" style={{ gap: 10, alignItems: 'end' }}>
          <Field label="Code"><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="LAUNCH20" /></Field>
          <Field label="Discount %"><input className="input" type="number" min="1" max="100" required value={form.percent_off} onChange={(e) => setForm({ ...form, percent_off: e.target.value })} /></Field>
          <Field label="Max uses (optional)"><input className="input" type="number" value={form.max_uses} onChange={(e) => setForm({ ...form, max_uses: e.target.value })} /></Field>
          <Field label="Expires (optional)"><input className="input" type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} /></Field>
        </div>
        <button className="btn btn-primary">Create coupon</button>
      </form>}
      <div className="panel mt">
        {!d ? <Loading /> : d.coupons?.length ? (
          <table className="table">
            <thead><tr><th>Code</th><th className="right">Discount</th><th className="right">Used</th><th>Expires</th><th>Status</th><th /></tr></thead>
            <tbody>{d.coupons.map((c) => (
              <tr key={c.id}><td><b>{c.code}</b></td><td className="right">{Number(c.percent_off)}%</td><td className="right">{c.uses}{c.max_uses ? ` of ${c.max_uses}` : ''}</td><td>{c.expires_at ? date(c.expires_at) : 'Never'}</td><td>{c.active ? <Badge tone="ok">Active</Badge> : <Badge>Off</Badge>}</td><td className="right">{canEdit && <button className="btn btn-quiet btn-sm" onClick={() => toggle(c)}>{c.active ? 'Turn off' : 'Turn on'}</button>}</td></tr>
            ))}</tbody>
          </table>
        ) : <Empty title="No coupons yet" />}
      </div>
    </>
  );
}

// ---------------- affiliates ----------------
export function AdminCommissions() {
  const canEdit = !!useApp().user?.can_edit;
  const { toast } = useApp();
  const [d, load] = useLoad('/admin/commissions');
  async function paid(c) {
    try { await post(`/admin/commissions/${c.id}/paid`); toast('Marked paid', 'ok'); load(); } catch (e) { toast(e.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Affiliate commissions</h1><p>Pay affiliates to their saved wallet, then mark the commission paid.</p></div></div>
      <div className="panel">
        {!d ? <Loading /> : d.commissions?.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Date</th><th>Affiliate</th><th className="right">Order</th><th className="right">Commission</th><th>Wallet</th><th>Status</th><th /></tr></thead>
              <tbody>{d.commissions.map((c) => (
                <tr key={c.id}>
                  <td>{date(c.created_at)}</td>
                  <td>{c.affiliate_name}<div className="faint" style={{ fontSize: '.78rem' }}>{c.affiliate_email}</div></td>
                  <td className="right">{money(c.order_amount)}</td>
                  <td className="right"><b>{money(c.amount)}</b></td>
                  <td className="muted" style={{ fontSize: '.8rem', maxWidth: 220, wordBreak: 'break-all' }}>{c.payout_wallet ? `${c.payout_network} ${c.payout_wallet}` : 'No wallet saved yet'}</td>
                  <td><Badge tone={c.status === 'paid' ? 'ok' : 'warn'}>{c.status === 'paid' ? 'Paid' : 'Pending'}</Badge></td>
                  <td className="right">{c.status === 'pending' && canEdit && <button className="btn btn-ghost btn-sm" onClick={() => paid(c)}>Mark paid</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="No commissions yet" />}
      </div>
    </>
  );
}

// ---------------- settings ----------------
const SETTING_FIELDS = [
  ['Brand', [['brand_name', 'Brand name'], ['company_name', 'Legal company name'], ['company_address', 'Company address (shown in the footer)'], ['support_email', 'Support email'], ['announcement', 'Announcement bar (leave empty to hide)']]],
  ['Social links', [['telegram_url', 'Telegram URL'], ['discord_url', 'Discord URL'], ['x_url', 'X URL']]],
  ['Trading', [['symbols', 'Tradable pairs (Binance USDT symbols, comma separated)', 'textarea'], ['commission_pct', 'Commission per side, % of trade size', 'number'], ['spread_bps', 'Extra spread on top of Binance, in basis points', 'number'], ['min_notional', 'Minimum trade size, USDT', 'number'], ['day_reset_utc_hour', 'Trading day starts at (UTC hour)', 'number']]],
  ['Payouts and affiliates', [['first_payout_after_days', 'Days from funding to first payout', 'number'], ['payout_interval_days', 'Days between payouts', 'number'], ['min_payout', 'Minimum payout, USD', 'number'], ['payout_networks', 'Payout networks (comma separated)'], ['affiliate_pct', 'Affiliate commission, % of order', 'number'], ['auto_fund', 'Fund passed accounts automatically, without review', 'checkbox'], ['require_kyc_for_payouts', 'Ask for an ID check before the first payout', 'checkbox']]],
];

function TelegramSettings({ s, setS }) {
  const { toast } = useApp();
  const [info, setInfo] = useState(null);
  useEffect(() => { get('/admin/telegram').then(setInfo).catch(() => setInfo({ ready: false, events: {} })); }, []);
  const ev = s.telegram_events || {};
  async function test() {
    try { const r = await post('/admin/telegram/test'); toast(`Test sent to ${r.sent} chat${r.sent === 1 ? '' : 's'}`, 'ok'); } catch (e) { toast(e.message, 'bad'); }
  }
  return (
    <div className="panel panel-pad" style={{ marginBottom: 16 }}>
      <h3 className="h3" style={{ marginBottom: 8 }}>Telegram alerts</h3>
      {info && !info.ready && (
        <div className="callout warn" style={{ marginBottom: 14 }}><div>
          <b>Not connected yet.</b> <span className="muted">In Telegram, message @BotFather, send /newbot and follow the steps. Copy the token it gives you and add it on Railway as a variable named TELEGRAM_BOT_TOKEN on the web service.</span>
        </div></div>
      )}
      <Field label="Chat IDs" hint="Who gets the alerts. Message your bot once, then get your ID from @userinfobot. For a group, add the bot to the group and use the group’s ID (it starts with -). Separate several with commas.">
        <input className="input" value={s.telegram_chat_ids || ''} placeholder="123456789, -1001234567890" onChange={(e) => setS({ ...s, telegram_chat_ids: e.target.value })} />
      </Field>
      <div style={{ display: 'grid', gap: 10, margin: '6px 0 16px' }}>
        {Object.entries(info?.events || {}).map(([k, label]) => (
          <label key={k} className="check"><input type="checkbox" checked={!!ev[k]} onChange={(e) => setS({ ...s, telegram_events: { ...ev, [k]: e.target.checked } })} /><span>{label}</span></label>
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" disabled={!info?.ready} onClick={test}>Send a test message</button>
      <span className="faint" style={{ marginLeft: 10, fontSize: '.84rem' }}>Save the settings first if you changed the chat IDs.</span>
    </div>
  );
}

export function AdminSettings() {
  const canEdit = !!useApp().user?.can_edit;
  const { toast } = useApp();
  const [s, setS] = useState(null);
  useEffect(() => { get('/admin/settings').then((d) => setS({ ...d.settings, symbols: d.settings.symbols.join(', '), payout_networks: d.settings.payout_networks.join(', ') })); }, []);
  if (!s) return <Loading />;
  async function save(e) {
    e.preventDefault();
    try {
      const { settings } = await put('/admin/settings', s);
      setS({ ...settings, symbols: settings.symbols.join(', '), payout_networks: settings.payout_networks.join(', ') });
      toast('Settings saved. Reload the website to see brand changes.', 'ok');
    } catch (e2) { toast(e2.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Settings</h1></div></div>
      <form onSubmit={save} style={{ maxWidth: 760 }}>
        <fieldset disabled={!canEdit} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        {SETTING_FIELDS.map(([group, fields]) => (
          <div className="panel panel-pad" key={group} style={{ marginBottom: 16 }}>
            <h3 className="h3" style={{ marginBottom: 16 }}>{group}</h3>
            {fields.map(([k, label, type]) => type === 'checkbox' ? (
              <label key={k} className="check" style={{ marginBottom: 14 }}><input type="checkbox" checked={!!s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} /><span>{label}</span></label>
            ) : (
              <Field key={k} label={label}>
                {type === 'textarea'
                  ? <textarea className="input" rows={3} value={s[k] ?? ''} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
                  : <input className="input" type={type || 'text'} step="any" value={s[k] ?? ''} onChange={(e) => setS({ ...s, [k]: e.target.value })} />}
              </Field>
            ))}
          </div>
        ))}
        <TelegramSettings s={s} setS={setS} />
        {canEdit && <button className="btn btn-primary btn-lg">Save settings</button>}
        </fieldset>
      </form>
    </>
  );
}
