import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { money, date, sizeLabel, plainPct } from '../../lib/format.js';
import { Badge, Empty, Field, Loading, Stat } from '../../components/ui.jsx';
import { PayoutModal } from './AccountDetail.jsx';
import { downloadCertificate } from '../../lib/certificate.js';
import { BadgeCheck, Award } from 'lucide-react';

const PAYOUT_TONE = { requested: 'warn', approved: 'info', paid: 'ok', rejected: 'bad' };
const PAYOUT_LABEL = { requested: 'Requested', approved: 'Approved', paid: 'Paid', rejected: 'Declined' };

export function Payouts() {
  const { settings, user, toast } = useApp();
  const [payouts, setPayouts] = useState(null);
  const [kyc, setKyc] = useState(null);
  const [funded, setFunded] = useState([]);
  const [modal, setModal] = useState(null);
  const load = useCallback(() => {
    get('/me/payouts').then((d) => setPayouts(d.payouts)).catch(() => setPayouts([]));
    get('/me/accounts').then((d) => setFunded(d.accounts.filter((a) => a.phase === 'funded' && a.status === 'active'))).catch(() => {});
    get('/me/kyc').then(setKyc).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!payouts) return <Loading />;
  const paid = payouts.filter((p) => p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0);
  const pending = payouts.filter((p) => p.status === 'requested' || p.status === 'approved').reduce((a, p) => a + Number(p.amount), 0);

  return (
    <>
      <div className="page-title"><div><h1>Payouts</h1><p>First payout {settings.first_payout_after_days} days after funding, then every {settings.payout_interval_days} days. Minimum {money(settings.min_payout, 0)}.</p></div></div>
      <div className="grid g3">
        <Stat label="Paid to you" value={money(paid)} tone={paid ? 'up' : ''} />
        <Stat label="In progress" value={money(pending)} />
        <Stat label="Funded accounts" value={funded.length} />
      </div>
      {kyc?.required && kyc.kyc_status !== 'approved' && (
        <div className={`callout ${kyc.kyc_status === 'rejected' ? 'bad' : 'warn'} mt`}>
          <div>
            <b>{kyc.kyc_status === 'pending' ? 'Your ID is being checked.' : kyc.kyc_status === 'rejected' ? 'Your ID check needs another try.' : 'Verify your identity to get paid.'}</b>{' '}
            <span className="muted">{kyc.kyc_status === 'pending' ? 'You can request a payout as soon as it’s approved, usually within one working day.' : kyc.kyc_status === 'rejected' ? kyc.kyc_note : 'We check every trader’s ID once, before the first payout. It takes about two minutes.'}</span>
          </div>
          {kyc.kyc_status !== 'pending' && <Link className="btn btn-primary" to="/app/profile#identity">{kyc.kyc_status === 'rejected' ? 'Send it again' : 'Verify my identity'}</Link>}
        </div>
      )}
      {funded.length > 0 && (
        <div className="panel mt">
          <div className="panel-head"><h2>Funded accounts</h2></div>
          <table className="table">
            <thead><tr><th>Account</th><th className="right">Balance</th><th className="right">Profit</th><th className="right">Your share</th><th /></tr></thead>
            <tbody>{funded.map((a) => {
              const profit = Number(a.balance) - Number(a.account_size);
              return (
                <tr key={a.id}>
                  <td><b>{a.login}</b> <span className="muted">{sizeLabel(Number(a.account_size))} {a.program_name}</span></td>
                  <td className="right">{money(a.balance)}</td>
                  <td className={`right ${profit >= 0 ? 'up' : 'down'}`}>{money(profit)}</td>
                  <td className="right">{money(Math.max(0, profit) * (a.rules?.profit_split || 0) / 100)}</td>
                  <td className="right"><button className="btn btn-ghost btn-sm" disabled={profit <= 0} onClick={() => setModal(a)}>Request payout</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <div className="panel mt">
        <div className="panel-head"><h2>History</h2></div>
        {payouts.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Requested</th><th>Account</th><th className="right">Profit</th><th className="right">Amount</th><th>To</th><th>Status</th><th>Transaction</th><th /></tr></thead>
              <tbody>{payouts.map((p) => (
                <tr key={p.id}>
                  <td>{date(p.created_at)}</td>
                  <td>{p.login}</td>
                  <td className="right">{money(p.gross_profit)}</td>
                  <td className="right"><b>{money(p.amount)}</b> <span className="faint">({plainPct(p.split_pct, 0)})</span></td>
                  <td className="muted">{p.network} {p.wallet_address.slice(0, 6)}…{p.wallet_address.slice(-4)}</td>
                  <td><Badge tone={PAYOUT_TONE[p.status]}>{PAYOUT_LABEL[p.status]}</Badge></td>
                  <td className="muted" style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.tx_hash || p.admin_note || '—'}</td>
                  <td className="right">{p.status === 'paid' && (
                    <button type="button" className="btn btn-quiet btn-sm nowrap" onClick={() => downloadCertificate({
                      kind: 'payout', name: user.name, amount: money(p.amount), program: `${sizeLabel(Number(p.account_size))} ${p.program_name || ''}`.trim(),
                      date: date(p.paid_at || p.updated_at || p.created_at), ref: `MBT-P${String(p.id).padStart(5, '0')}`,
                    }, `my-block-trade-payout-${p.id}.png`).catch(() => toast('Could not make the certificate', 'bad'))}><Award size={15} aria-hidden="true" /> Certificate</button>
                  )}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="No payouts yet">{funded.length ? 'Request one from a funded account once the payout window opens.' : <>Payouts start once you have a funded account. <Link to="/app/new">Start a challenge</Link></>}</Empty>}
      </div>
      {modal && <PayoutModal account={modal} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }} />}
    </>
  );
}

export function Affiliate() {
  const { toast } = useApp();
  const [d, setD] = useState(null);
  useEffect(() => { get('/me/affiliate').then(setD).catch(() => setD({ error: true })); }, []);
  if (!d) return <Loading />;
  if (d.error) return <Empty title="Couldn’t load your affiliate data" />;
  async function copy() {
    try { await navigator.clipboard.writeText(d.link); toast('Link copied', 'ok'); } catch { toast('Copy failed — select the link and copy it', 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Affiliate</h1><p>Earn {plainPct(d.pct)} of every challenge bought by traders who sign up with your link.</p></div></div>
      <div className="panel panel-pad">
        <Field label="Your referral link">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input" readOnly value={d.link} onFocus={(e) => e.target.select()} />
            <button className="btn btn-primary" onClick={copy}>Copy link</button>
          </div>
        </Field>
        <p className="hint" style={{ margin: 0 }}>Code: <b>{d.code}</b>. Traders can also type it when they sign up.</p>
      </div>
      <div className="grid g3 mt">
        <Stat label="Traders referred" value={d.referrals} />
        <Stat label="Commission earned" value={money(d.total)} tone={d.total ? 'up' : ''} />
        <Stat label="Waiting to be paid" value={money(d.pending)} />
      </div>
      <div className="panel mt">
        <div className="panel-head"><h2>Commissions</h2></div>
        {d.commissions.length ? (
          <table className="table">
            <thead><tr><th>Date</th><th>Trader</th><th className="right">Order</th><th className="right">Commission</th><th>Status</th></tr></thead>
            <tbody>{d.commissions.map((c) => (
              <tr key={c.id}><td>{date(c.created_at)}</td><td>{c.buyer}</td><td className="right">{money(c.order_amount)}</td><td className="right up">{money(c.amount)}</td><td><Badge tone={c.status === 'paid' ? 'ok' : 'warn'}>{c.status === 'paid' ? 'Paid' : 'Pending'}</Badge></td></tr>
            ))}</tbody>
          </table>
        ) : <Empty title="No commissions yet">Share your link. Commissions appear here as soon as a referred trader pays for a challenge.</Empty>}
      </div>
    </>
  );
}

export function Profile() {
  const { user, setUser, toast } = useApp();
  const [form, setForm] = useState({ name: user?.name || '', country: user?.country || '' });
  const [pw, setPw] = useState({ current: '', password: '' });
  async function saveProfile(e) {
    e.preventDefault();
    try { const { user: u } = await post('/auth/profile', form); setUser(u); toast('Profile saved', 'ok'); } catch (e2) { toast(e2.message, 'bad'); }
  }
  async function savePw(e) {
    e.preventDefault();
    try { await post('/auth/password', pw); setPw({ current: '', password: '' }); toast('Password changed', 'ok'); } catch (e2) { toast(e2.message, 'bad'); }
  }
  return (
    <>
      <div className="page-title"><div><h1>Profile</h1><p>{user?.email}</p></div></div>
      <div className="grid g2" style={{ maxWidth: 900 }}>
        <form className="panel panel-pad" onSubmit={saveProfile}>
          <h3 className="h3" style={{ marginBottom: 16 }}>Details</h3>
          <Field label="Full name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Country"><input className="input" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
          <button className="btn btn-primary">Save details</button>
        </form>
        <form className="panel panel-pad" onSubmit={savePw}>
          <h3 className="h3" style={{ marginBottom: 16 }}>Password</h3>
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field>
          <button className="btn btn-primary">Change password</button>
        </form>
      </div>
      <IdentityCheck />
    </>
  );
}

// photos are shrunk in the browser before upload so they're small but readable
function shrinkPhoto(file, max = 1800) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error('Choose a photo (JPG, PNG or WebP)'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      if (Math.min(c.width, c.height) < 400) return reject(new Error('This photo is too small. Use a sharper one.'));
      resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file could not be opened as a photo')); };
    img.src = url;
  });
}

function PhotoPick({ label, hint, value, onChange }) {
  const { toast } = useApp();
  return (
    <label className={`kyc-pick ${value ? 'has' : ''}`}>
      <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        try { onChange(await shrinkPhoto(f)); } catch (err) { toast(err.message, 'bad'); }
      }} />
      {value ? <img src={value} alt="" /> : <span className="kyc-pick-empty" aria-hidden="true">+</span>}
      <span className="kyc-pick-text"><b>{label}</b><span>{value ? 'Tap to change' : hint}</span></span>
    </label>
  );
}

export function IdentityCheck() {
  const { user, toast } = useApp();
  const [k, setK] = useState(null);
  const [form, setForm] = useState({ full_name: '', country: '', doc_type: 'passport', front: '', back: '', selfie: '' });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => get('/me/kyc').then((d) => {
    setK(d);
    setForm((f) => ({ ...f, full_name: d.kyc_full_name || user?.name || '', country: d.kyc_country || user?.country || '', doc_type: d.kyc_doc_type || 'passport' }));
  }).catch(() => setK({ kyc_status: 'none' })), [user]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (k && location.hash === '#identity') document.getElementById('identity')?.scrollIntoView({ block: 'start' }); }, [k]);
  if (!k) return null;
  const needsBack = form.doc_type !== 'passport';
  const ready = form.full_name.trim() && form.country.trim() && form.front && form.selfie && (!needsBack || form.back);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try { await post('/me/kyc', form); toast('Sent. We’ll check it soon.', 'ok'); setForm((f) => ({ ...f, front: '', back: '', selfie: '' })); load(); } catch (e2) { toast(e2.message, 'bad'); } finally { setBusy(false); }
  }
  const st = k.kyc_status;
  return (
    <section className="panel panel-pad mt" id="identity" style={{ maxWidth: 900 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <h3 className="h3" style={{ margin: 0 }}>Identity check</h3>
          <p className="muted" style={{ margin: '6px 0 0' }}>{k.required ? 'Needed once, before your first payout.' : 'We may ask for this before a payout.'} Your photos are only seen by our payouts team.</p>
        </div>
        <Badge tone={st === 'approved' ? 'ok' : st === 'pending' ? 'warn' : st === 'rejected' ? 'bad' : 'info'}>
          {st === 'approved' ? 'Verified' : st === 'pending' ? 'Being checked' : st === 'rejected' ? 'Needs another try' : 'Not started'}
        </Badge>
      </div>
      {st === 'approved' && <p className="kyc-done"><BadgeCheck size={20} aria-hidden="true" /> Verified as <b>{k.kyc_full_name}</b>. You don’t need to do anything else.</p>}
      {st === 'pending' && <p className="muted" style={{ marginBottom: 0 }}>We received your documents on {date(k.kyc_submitted_at)}. Checks usually take less than one working day.</p>}
      {(st === 'none' || st === 'rejected') && (
        <form onSubmit={submit} style={{ marginTop: 18 }}>
          {st === 'rejected' && k.kyc_note && <div className="callout bad" style={{ marginTop: 0 }}><div><b>What to fix:</b> <span className="muted">{k.kyc_note}</span></div></div>}
          <div className="grid g3">
            <Field label="Full name, as on the document"><input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label="Issuing country"><input className="input" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
            <Field label="Document">
              <select className="input" value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value, back: '' })}>
                {Object.entries(k.docTypes || { passport: 'Passport', id_card: 'ID card', driving_licence: 'Driving licence' }).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
          </div>
          <div className={`kyc-picks ${needsBack ? 'three' : ''}`}>
            <PhotoPick label={form.doc_type === 'passport' ? 'Photo page' : 'Front'} hint="All four corners in view, no glare" value={form.front} onChange={(v) => setForm((f) => ({ ...f, front: v }))} />
            {needsBack && <PhotoPick label="Back" hint="All four corners in view" value={form.back} onChange={(v) => setForm((f) => ({ ...f, back: v }))} />}
            <PhotoPick label="Selfie with the document" hint="Hold it next to your face" value={form.selfie} onChange={(v) => setForm((f) => ({ ...f, selfie: v }))} />
          </div>
          <button className="btn btn-primary" disabled={!ready || busy}>{busy ? 'Sending…' : 'Send for checking'}</button>
        </form>
      )}
    </section>
  );
}
