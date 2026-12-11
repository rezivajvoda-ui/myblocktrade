import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../lib/api.js';
import { money, signedMoney, phaseName, sizeLabel } from '../../lib/format.js';
import { Bar, Empty, Loading, StatusBadge, Badge } from '../../components/ui.jsx';

export function ruleProgress(acc, equity) {
  const L = acc.limits || {};
  const size = Number(acc.account_size);
  const dailyRoom = equity - L.dailyFloor;
  const maxRoom = equity - L.maxFloor;
  return {
    size,
    target: L.targetBalance ? Math.max(0, ((equity - size) / (L.targetBalance - size)) * 100) : null,
    targetLeft: L.targetBalance ? L.targetBalance - equity : null,
    dailyUsed: L.dailyAmt ? Math.max(0, 100 - (dailyRoom / L.dailyAmt) * 100) : 0,
    maxUsed: L.maxAmt ? Math.max(0, 100 - (maxRoom / L.maxAmt) * 100) : 0,
    dailyRoom: Number.isFinite(dailyRoom) ? dailyRoom : null,
    maxRoom: Number.isFinite(maxRoom) ? maxRoom : null,
  };
}

const lossTone = (used) => (used > 75 ? 'bad' : used > 45 ? 'warn' : '');

function AccountCard({ a }) {
  const equity = Number(a.equity);
  const pnl = equity - Number(a.account_size);
  const r = ruleProgress(a, equity);
  const live = a.status === 'active';
  return (
    <div className="panel acc-card">
      <div className="spread">
        <div className="row" style={{ gap: 8 }}>
          <Badge tone="info">{phaseName(a)}</Badge>
          <StatusBadge status={a.status} />
        </div>
        <span className="faint" style={{ fontSize: '.82rem' }}>{a.login}</span>
      </div>
      <div className="spread" style={{ marginTop: 14, alignItems: 'flex-end' }}>
        <div>
          <div className="size">{sizeLabel(Number(a.account_size))}</div>
          <div className="muted" style={{ fontSize: '.88rem' }}>{a.program_name}</div>
        </div>
        <div className="right">
          <div className="num" style={{ fontWeight: 750 }}>{money(equity)}</div>
          <div className={`num ${pnl >= 0 ? 'up' : 'down'}`} style={{ fontSize: '.88rem' }}>{signedMoney(pnl)}</div>
        </div>
      </div>
      {live && (
        <div className="acc-rules">
          {r.target != null && (
            <div className="acc-rule">
              <div className="spread"><span>Profit target</span><span>{r.targetLeft > 0 ? `${money(r.targetLeft)} to go` : 'Reached'}</span></div>
              <Bar value={r.target} tone="ok" />
            </div>
          )}
          <div className="acc-rule">
            <div className="spread"><span>Daily loss room</span><span>{money(r.dailyRoom)}</span></div>
            <Bar value={r.dailyUsed} tone={lossTone(r.dailyUsed)} />
          </div>
          <div className="acc-rule">
            <div className="spread"><span>Max loss room</span><span>{money(r.maxRoom)}</span></div>
            <Bar value={r.maxUsed} tone={lossTone(r.maxUsed)} />
          </div>
        </div>
      )}
      {a.status === 'failed' && <p className="down" style={{ fontSize: '.86rem', margin: '14px 0 0' }}>{a.fail_reason}</p>}
      {a.status === 'review' && <p className="muted" style={{ fontSize: '.86rem', margin: '14px 0 0' }}>Passed. We’re reviewing the account before it goes funded.</p>}
      {a.status === 'awaiting_fee' && <p style={{ fontSize: '.86rem', margin: '14px 0 0', color: 'var(--marigold)' }}>Passed. Pay the activation fee to get funded.</p>}
      <div className="row" style={{ marginTop: 18 }}>
        {live && <Link className="btn btn-primary btn-sm" to={`/app/trade/${a.id}`}>Trade</Link>}
        <Link className="btn btn-ghost btn-sm" to={`/app/accounts/${a.id}`}>Details</Link>
      </div>
    </div>
  );
}

export default function Accounts() {
  const [accounts, setAccounts] = useState(null);
  const [showClosed, setShowClosed] = useState(false);
  useEffect(() => {
    const load = () => get('/me/accounts').then((d) => setAccounts(d.accounts)).catch(() => setAccounts([]));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  if (!accounts) return <Loading />;
  const open = accounts.filter((a) => a.status !== 'failed' && a.status !== 'closed');
  const closed = accounts.filter((a) => a.status === 'failed' || a.status === 'closed');

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Your accounts</h1>
          <p>{open.length ? `${open.length} open account${open.length > 1 ? 's' : ''}` : 'Start a challenge to get your first account.'}</p>
        </div>
        <Link className="btn btn-primary" to="/app/new">New challenge</Link>
      </div>
      {!open.length && (
        <div className="panel">
          <Empty title="No open accounts">
            Pick a program and account size. Your account opens as soon as the payment confirms.
            <div style={{ marginTop: 16 }}><Link className="btn btn-primary" to="/app/new">Choose a challenge</Link></div>
          </Empty>
        </div>
      )}
      <div className="grid g3">
        {open.map((a) => <AccountCard key={a.id} a={a} />)}
      </div>
      {closed.length > 0 && (
        <div className="mt2">
          <button className="btn btn-quiet" onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Hide' : 'Show'} {closed.length} closed account{closed.length > 1 ? 's' : ''}</button>
          {showClosed && <div className="grid g3 mt">{closed.map((a) => <AccountCard key={a.id} a={a} />)}</div>}
        </div>
      )}
    </>
  );
}
