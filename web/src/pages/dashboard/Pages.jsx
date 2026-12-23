// Dashboard pages: risk flags, activity log, trader profile.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { get, post } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { money, date, dateTime } from '../../lib/format.js';
import { Badge, Empty, Loading, Modal, StatusBadge } from '../../components/ui.jsx';

const FLAG_LABEL = { shared_ip: 'Same internet address', hedging: 'Opposite trades', one_trade: 'One big trade' };

export function FlagList({ flags }) {
  if (!flags?.length) return null;
  return (
    <div className="flag-box" role="note">
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <b>Check before paying out</b>
        <ul>{flags.map((f, i) => <li key={i}>{typeof f === 'string' ? f : f.message}</li>)}</ul>
      </div>
    </div>
  );
}

export function ExportButton({ kind }) {
  return <a className="btn btn-ghost btn-sm" href={`/api/admin/export/${kind}`} download>Download CSV</a>;
}

// ---------------------------------------------------------------- risk flags

export function RiskPage() {
  const [d, setD] = useState(null);
  useEffect(() => { get('/admin/risk').then(setD).catch((e) => setD({ error: e.message })); }, []);
  if (!d) return <Loading />;
  if (d.error) return <Empty title="Couldn’t load risk flags">{d.error}</Empty>;
  const groups = ['shared_ip', 'hedging', 'one_trade'].map((t) => [t, d.flags.filter((f) => f.type === t)]);
  return (
    <>
      <div className="page-title"><div><h1>Risk flags</h1><p>Signs worth checking before you approve a payout. A flag isn’t proof: look at the trader’s profile and trades first.</p></div></div>
      <div className="flag-explain">
        <div><b>Same internet address</b><span>Two or more traders signed in from the same IP address in the last 90 days. Could be one person with several accounts, or people sharing an office or Wi-Fi.</span></div>
        <div><b>Opposite trades</b><span>Linked accounts (same trader, or traders on the same address) opened opposite trades on the same pair within 5 minutes. A common way to pass by hedging.</span></div>
        <div><b>One big trade</b><span>A single trade made more than half the account’s profit. Not against the rules on its own, but worth a look.</span></div>
      </div>
      {!d.flags.length ? <Empty title="No risk flags right now">New flags appear here automatically.</Empty> : groups.map(([t, list]) => list.length > 0 && (
        <div className="panel" key={t} style={{ marginBottom: 16 }}>
          <div className="panel-head"><h2>{FLAG_LABEL[t]} <span className="faint">· {list.length}</span></h2></div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Trader</th><th>Account</th><th>What we found</th><th>Level</th></tr></thead>
              <tbody>{list.map((f, i) => (
                <tr key={i}>
                  <td>{f.user ? <Link to={`/dashboard/users/${f.user_id}`}><b>{f.user.name}</b></Link> : '—'}<div className="faint" style={{ fontSize: '.78rem' }}>{f.user?.email}</div></td>
                  <td>{f.account ? <Link to={`/dashboard/accounts/${f.account_id}`}>{f.account.login}</Link> : <span className="faint">All accounts</span>}</td>
                  <td>{f.message}{f.ip && <div className="faint" style={{ fontSize: '.78rem' }}>IP {f.ip}</div>}</td>
                  <td>{f.severity === 'high' ? <Badge tone="bad">High</Badge> : <Badge tone="warn">Medium</Badge>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- activity log

const ACTIONS = {
  'POST /accounts/:id/approve': (p) => ['Approved and funded account', 'acc', p.id],
  'POST /accounts/:id/fail': (p, d) => [`Closed account${d.reason ? ` (“${d.reason}”)` : ''}`, 'acc', p.id],
  'POST /accounts/:id/note': () => ['Added a note to account', 'acc'],
  'POST /accounts/grant': (p, d) => [`Gave a free $${Number(d.size || 0).toLocaleString('en-US')} account`, 'user', d.userId || d.user_id],
  'POST /accounts/:id/retry': () => ['Gave a free retry for account', 'acc'],
  'POST /accounts/:id/reset': (p, d) => [`Reset account${d.reason ? ` (“${d.reason}”)` : ''}`, 'acc'],
  'POST /accounts/:id/adjust': (p, d) => [`Changed the balance by ${Number(d.amount) > 0 ? '+' : ''}${money(d.amount)} (“${d.reason || ''}”) on account`, 'acc'],
  'POST /payouts/:id/approve': () => ['Approved payout', 'payout'],
  'POST /payouts/:id/paid': (p, d) => [`Marked payout as paid${d.tx_hash ? ` (tx ${String(d.tx_hash).slice(0, 12)}…)` : ''}`, 'payout'],
  'POST /payouts/:id/reject': (p, d) => [`Declined payout${d.note ? ` (“${d.note}”)` : ''}`, 'payout'],
  'POST /orders/:id/mark-paid': () => ['Marked order as paid by hand', 'order'],
  'POST /orders/:id/cancel': () => ['Cancelled order', 'order'],
  'POST /programs': (p, d) => [`Created program “${d.name || ''}”`],
  'PUT /programs/:id': (p, d) => [`Changed program “${d.name || p.id}”`],
  'PATCH /users/:id': (p, d) => [d.role ? (d.role === 'admin' ? 'Made admin:' : d.role === 'manager' ? 'Made manager:' : 'Removed team access from') : d.status === 'banned' ? 'Suspended' : 'Reactivated', 'user'],
  'POST /kyc/:userId/approve': (p) => ['Approved the ID check of', 'user', p.userId],
  'POST /kyc/:userId/reject': (p, d) => [`Sent back the ID check${d.note ? ` (“${d.note}”)` : ''} of`, 'user', p.userId],
  'POST /admins': (p, d) => [`Added ${d.role === 'manager' ? 'a manager' : 'an admin'}: ${d.email || ''}`],
  'POST /users/:id/password-link': () => ['Made a password link for', 'user'],
  'POST /coupons': (p, d) => [`Created coupon ${d.code || ''}`],
  'PATCH /coupons/:id': () => ['Changed a coupon'],
  'POST /commissions/:id/paid': () => ['Marked an affiliate commission as paid'],
  'PUT /settings': (p, d) => [`Changed settings (${Object.keys(d).length} field${Object.keys(d).length === 1 ? '' : 's'})`],
  'POST /telegram/test': () => ['Sent a Telegram test message'],
};

function describe(e) {
  const p = e.params || {}, d = e.details || {};
  const f = ACTIONS[`${e.method} ${e.route}`];
  const [text, kind, id] = f ? f(p, d) : [`${e.method} ${e.route}`];
  const target = id ?? p.id;
  const link = kind === 'acc' ? `/dashboard/accounts/${target}` : kind === 'user' && target ? `/dashboard/users/${target}` : kind === 'payout' ? '/dashboard/payouts' : kind === 'order' ? '/dashboard/orders' : null;
  const label = kind === 'acc' ? `#${target}` : kind === 'user' ? `user #${target}` : kind === 'payout' ? `#${target}` : kind === 'order' ? `#${target}` : null;
  return { text, link, label };
}

export function AuditPage() {
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(true);
  const load = useCallback((before) => get(`/admin/audit${before ? `?before=${before}` : ''}`).then((d) => {
    setRows((r) => (before ? [...(r || []), ...d.entries] : d.entries));
    setMore(d.entries.length === 100);
  }).catch(() => setRows((r) => r || [])), []);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <Loading />;
  return (
    <>
      <div className="page-title"><div><h1>Activity log</h1><p>Every change made in the dashboard: who did it and when. Passwords and links are never recorded.</p></div></div>
      <div className="panel">
        {!rows.length ? <Empty title="Nothing recorded yet">Approvals, payouts, edits and settings changes show up here.</Empty> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
              <tbody>{rows.map((e) => {
                const x = describe(e);
                return (
                  <tr key={e.id}>
                    <td className="nowrap">{dateTime(e.created_at)}</td>
                    <td>{e.admin_email}</td>
                    <td>{x.text} {x.label && (x.link ? <Link to={x.link}>{x.label}</Link> : x.label)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </div>
      {more && rows.length > 0 && <div style={{ marginTop: 14 }}><button className="btn btn-ghost" onClick={() => load(rows[rows.length - 1].id)}>Show older</button></div>}
    </>
  );
}

// ---------------------------------------------------------------- trader profile

const short = (ua = '') => {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return `${br ? `${br} on ` : ''}${os}`;
};

export function UserProfile() {
  const { id } = useParams();
  const { toast, user: me } = useApp();
  const [d, setD] = useState(null);
  const [link, setLink] = useState(null);
  useEffect(() => { setD(null); get(`/admin/users/${id}`).then(setD).catch((e) => setD({ error: e.message })); }, [id]);
  if (!d) return <Loading />;
  if (d.error) return <Empty title="Not found">{d.error}</Empty>;
  const u = d.user;
  const spent = d.orders.filter((o) => o.status === 'paid').reduce((s, o) => s + Number(o.amount), 0);
  const paidOut = d.payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0);
  async function passwordLink() {
    try { setLink(await post(`/admin/users/${u.id}/password-link`)); } catch (e) { toast(e.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title">
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            {u.role === 'admin' ? <Badge tone="warn">Admin</Badge> : u.role === 'manager' ? <Badge tone="warn">Manager</Badge> : <Badge tone="info">Trader</Badge>}
            {u.status === 'banned' && <Badge tone="bad">Suspended</Badge>}
          </div>
          <h1>{u.name}</h1>
          <p>{u.email}{u.country ? ` · ${u.country}` : ''} · joined {date(u.created_at)}{u.last_login_at ? ` · last sign-in ${dateTime(u.last_login_at)}` : ''}{u.referred_by_email ? ` · referred by ${u.referred_by_email}` : ''}</p>
        </div>
        <div className="row">{me?.can_edit && <button className="btn btn-ghost" onClick={passwordLink}>Password link</button>}<Link className="btn btn-ghost" to="/dashboard/users">All users</Link></div>
      </div>
      <FlagList flags={d.flags} />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="panel stat"><div className="label">Spent</div><div className="value">{money(spent)}</div><div className="sub">{d.orders.filter((o) => o.status === 'paid').length} paid orders</div></div>
        <div className="panel stat"><div className="label">Paid out</div><div className="value">{money(paidOut)}</div><div className="sub">{d.payouts.length} payout requests</div></div>
        <div className="panel stat"><div className="label">Accounts</div><div className="value">{d.accounts.length}</div><div className="sub">{d.accounts.filter((a) => a.phase === 'funded' && a.status === 'active').length} funded now</div></div>
        <div className="panel stat"><div className="label">Firm result</div><div className="value">{money(spent - paidOut)}</div><div className="sub">what they paid minus what they got</div></div>
      </div>
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>Accounts</h2></div>
        {d.accounts.length ? (
          <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr><th>Account</th><th>Program</th><th>Stage</th><th>Status</th><th className="right">Equity</th><th>Opened</th></tr></thead>
            <tbody>{d.accounts.map((a) => <tr key={a.id}><td><Link to={`/dashboard/accounts/${a.id}`}><b>{a.login}</b></Link></td><td>{a.program_name} · {money(a.account_size, 0)}</td><td>{a.phase === 'funded' ? 'Funded' : a.phase === 'phase2' ? 'Phase 2' : 'Phase 1'}</td><td><StatusBadge status={a.status} /></td><td className="right">{money(a.equity)}</td><td className="nowrap">{date(a.created_at)}</td></tr>)}</tbody></table></div>
        ) : <Empty title="No accounts yet" />}
      </div>
      <div className="grid g2" style={{ marginBottom: 16 }}>
        <div className="panel">
          <div className="panel-head"><h2>Orders</h2></div>
          {d.orders.length ? <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr><th>#</th><th>What</th><th className="right">Paid</th><th>Status</th></tr></thead>
            <tbody>{d.orders.map((o) => <tr key={o.id}><td>{o.id}</td><td>{o.kind === 'pass_fee' ? 'Activation fee' : o.kind === 'grant' ? 'Free account' : o.program} · {money(o.account_size, 0)}<div className="faint" style={{ fontSize: '.78rem' }}>{dateTime(o.created_at)}{o.coupon_code ? ` · ${o.coupon_code}` : ''}</div></td><td className="right">{money(o.amount)}</td><td>{o.status}</td></tr>)}</tbody></table></div> : <Empty title="No orders" />}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Payouts</h2></div>
          {d.payouts.length ? <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr><th>Account</th><th className="right">Amount</th><th>Status</th><th>Requested</th></tr></thead>
            <tbody>{d.payouts.map((p) => <tr key={p.id}><td>{p.login}<div className="faint" style={{ fontSize: '.78rem' }}>{p.network}</div></td><td className="right">{money(p.amount)}</td><td>{p.status}</td><td className="nowrap">{date(p.created_at)}</td></tr>)}</tbody></table></div> : <Empty title="No payouts" />}
        </div>
      </div>
      <div className="grid g2">
        <div className="panel">
          <div className="panel-head"><h2>Recent sign-ins</h2></div>
          {d.logins.length ? <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr><th>When</th><th>Internet address</th><th>Device</th></tr></thead>
            <tbody>{d.logins.map((l, i) => <tr key={i}><td className="nowrap">{dateTime(l.created_at)}</td><td className="num">{l.ip}</td><td>{short(l.user_agent)}</td></tr>)}</tbody></table></div> : <Empty title="No sign-ins recorded yet">Sign-ins are recorded from now on.</Empty>}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Other people on the same address</h2></div>
          {d.linked.length ? <div style={{ overflowX: 'auto' }}><table className="table"><thead><tr><th>Person</th><th>Shared address</th></tr></thead>
            <tbody>{d.linked.map((o, i) => <tr key={i}><td><Link to={`/dashboard/users/${o.id}`}><b>{o.name}</b></Link><div className="faint" style={{ fontSize: '.78rem' }}>{o.email}</div></td><td className="num">{o.ip}</td></tr>)}</tbody></table></div>
            : <div className="panel-pad muted">Nobody else has signed in from this person’s addresses.</div>}
        </div>
      </div>
      {link && (
        <Modal title="Password link" onClose={() => setLink(null)}>
          <p>Send this link to <b>{u.email}</b>. It lets them choose a new password.</p>
          <div className="linkbox">
            <input className="input" readOnly value={link.link} onFocus={(e) => e.target.select()} aria-label="One-time link" />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigator.clipboard.writeText(link.link).then(() => toast('Link copied', 'ok'))}>Copy link</button>
            <p className="faint" style={{ margin: '10px 0 0', fontSize: '.84rem' }}>It works once and expires in {link.expires}. Making a new link cancels this one.</p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button className="btn btn-primary" onClick={() => setLink(null)}>Done</button></div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- ID checks
const DOC_NAME = { passport: 'Passport', id_card: 'ID card', driving_licence: 'Driving licence' };
const DOC_PART = { front: 'Front', back: 'Back', selfie: 'Selfie' };

export function KycPage() {
  const { toast, user: me } = useApp();
  const canEdit = !!me?.can_edit;
  const [tab, setTab] = useState('pending');
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const [zoom, setZoom] = useState(null);
  const load = useCallback(() => get(`/admin/kyc?status=${tab}`).then(setD).catch(() => setD({ checks: [], counts: {} })), [tab]);
  useEffect(() => { setD(null); load(); }, [load]);
  async function decide(c, ok) {
    try {
      if (ok) await post(`/admin/kyc/${c.id}/approve`);
      else await post(`/admin/kyc/${c.id}/reject`, { note });
      toast(ok ? `${c.name} is verified` : `${c.name} was asked to send it again`, 'ok');
      setOpen(null); setNote(''); load();
    } catch (e) { toast(e.message, 'bad'); }
  }
  const counts = d?.counts || {};
  return (
    <>
      <div className="page-title"><div><h1>ID checks</h1><p>Traders send a document and a selfie once, before their first payout. Approve when the name, photo and selfie match.</p></div></div>
      <div className="range" style={{ marginBottom: 14 }} role="group" aria-label="Show">
        {[['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Sent back']].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={tab === v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>{l}{counts[v] ? ` (${counts[v]})` : ''}</button>
        ))}
      </div>
      <div className="panel">
        {!d ? <Loading /> : d.checks.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Trader</th><th>Name on document</th><th>Document</th><th>Sent</th><th className="right">Funded accounts</th><th>{tab === 'pending' ? '' : 'Checked by'}</th><th /></tr></thead>
              <tbody>{d.checks.map((c) => (
                <tr key={c.id}>
                  <td><Link to={`/dashboard/users/${c.id}`}><b>{c.name}</b></Link><div className="faint">{c.email}</div></td>
                  <td>{c.kyc_full_name}{c.kyc_full_name && c.name && c.kyc_full_name.trim().toLowerCase() !== c.name.trim().toLowerCase() && <> <Badge tone="warn">Different from account name</Badge></>}</td>
                  <td>{DOC_NAME[c.kyc_doc_type] || c.kyc_doc_type} <span className="faint">{c.kyc_country}</span></td>
                  <td className="nowrap">{dateTime(c.kyc_submitted_at)}</td>
                  <td className="right">{c.funded}</td>
                  <td className="muted">{tab === 'pending' ? '' : <>{c.reviewed_by}{c.kyc_note && <div className="faint">{c.kyc_note}</div>}</>}</td>
                  <td className="right"><button type="button" className={`btn btn-sm ${canEdit && tab === 'pending' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setOpen(c); setNote(''); }}>{canEdit && tab === 'pending' ? 'Review' : 'View'}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title={tab === 'pending' ? 'Nothing to check' : 'None yet'}>{tab === 'pending' ? 'New ID checks appear here as soon as a trader sends them.' : 'Checks you decide on move here.'}</Empty>}
      </div>
      {open && (
        <Modal title={`ID check: ${open.name}`} onClose={() => setOpen(null)} wide>
          <dl className="kyc-facts">
            <div><dt>Name on document</dt><dd>{open.kyc_full_name}</dd></div>
            <div><dt>Account name</dt><dd>{open.name}</dd></div>
            <div><dt>Document</dt><dd>{DOC_NAME[open.kyc_doc_type] || open.kyc_doc_type}, {open.kyc_country}</dd></div>
            <div><dt>Account country</dt><dd>{open.country || '—'}</dd></div>
          </dl>
          <div className="kyc-docs">
            {(open.docs || []).map((k) => {
              const src = `/api/admin/kyc/${open.id}/doc/${k}?v=${encodeURIComponent(open.kyc_submitted_at)}`;
              return (
                <button type="button" key={k} className="kyc-doc" onClick={() => setZoom(src)} aria-label={`Open ${DOC_PART[k] || k} full size`}>
                  <img src={src} alt={`${DOC_PART[k] || k} of the document`} loading="lazy" />
                  <span>{DOC_PART[k] || k}</span>
                </button>
              );
            })}
          </div>
          {open.kyc_status === 'pending' ? canEdit && (
            <>
              <label className="field" style={{ marginTop: 14 }}>
                <span>If something is wrong, tell the trader what to fix</span>
                <input className="input" value={note} maxLength={300} placeholder="For example: the photo is blurry, please retake it in daylight" onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" disabled={!note.trim()} onClick={() => decide(open, false)}>Send back</button>
                <button type="button" className="btn btn-primary" onClick={() => decide(open, true)}>Approve</button>
              </div>
            </>
          ) : (
            <p className="muted" style={{ marginBottom: 0 }}>{open.kyc_status === 'approved' ? 'Approved' : 'Sent back'} by {open.reviewed_by || 'a team member'} on {dateTime(open.kyc_reviewed_at)}.{open.kyc_note ? ` Note: ${open.kyc_note}` : ''}</p>
          )}
        </Modal>
      )}
      {zoom && <div className="kyc-zoom" role="dialog" aria-label="Photo, full size" onClick={() => setZoom(null)} onKeyDown={(e) => e.key === 'Escape' && setZoom(null)} tabIndex={-1}><img src={zoom} alt="Document, full size" /><button type="button" className="btn btn-ghost" onClick={() => setZoom(null)} autoFocus>Close</button></div>}
    </>
  );
}
