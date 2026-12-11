import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../lib/api.js';
import { money, pct, PHASE_LABEL } from '../../lib/format.js';
import { Empty, Loading } from '../../components/ui.jsx';
import { Podium } from '../../components/Art.jsx';

export function LeaderTable({ leaders, compact }) {
  if (!leaders) return <Loading />;
  if (!leaders.length)
    return (
      <div className="table-wrap" style={{ borderColor: 'var(--line)' }}>
        <Empty title="No one on the board yet">Accounts in profit show up here automatically. <Link to="/register">Start a challenge</Link> and take the first spot.</Empty>
      </div>
    );
  return (
    <div className="table-wrap" style={{ borderColor: 'var(--line)' }}>
      <table className="table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>Trader</th>
            {!compact && <th>Country</th>}
            <th>Program</th>
            <th className="right">Account</th>
            {!compact && <th>Stage</th>}
            {!compact && <th className="right">Trades</th>}
            <th className="right">Profit</th>
            <th className="right">Return</th>
          </tr>
        </thead>
        <tbody>
          {leaders.map((l) => (
            <tr key={l.rank}>
              <td><b>{l.rank}</b></td>
              <td>{l.name}</td>
              {!compact && <td className="muted">{l.country || '—'}</td>}
              <td className="muted">{l.program}</td>
              <td className="right">{money(l.size, 0)}</td>
              {!compact && <td>{PHASE_LABEL[l.phase]}</td>}
              {!compact && <td className="right">{l.trades}</td>}
              <td className="right up">{money(l.profit)}</td>
              <td className="right up"><b>{pct(l.profitPct)}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Leaderboard() {
  const [leaders, setLeaders] = useState(null);
  useEffect(() => {
    const load = () => get('/public/leaderboard').then((d) => setLeaders(d.leaders)).catch(() => setLeaders([]));
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="wrap" style={{ paddingBottom: 90 }}>
      <div className="page-head section-head" style={{ marginBottom: 0 }}>
        <h1 className="display h2">Leaderboard</h1>
        <p className="muted">Active challenge and funded accounts ranked by return on their starting balance. Updates every 30 seconds.</p>
      </div>
      {leaders && leaders.length > 0 && <div style={{ margin: '10px 0 56px' }}><Podium leaders={leaders} fmt={pct} /></div>}
      <LeaderTable leaders={leaders} />
    </div>
  );
}
