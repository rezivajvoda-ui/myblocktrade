// Growth: where traders come from, how many buy, how many come back, and what coupons and affiliates bring in.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../lib/api.js';
import { money } from '../../lib/format.js';
import { Badge, Loading, Empty } from '../../components/ui.jsx';
import { ColumnChart, BarList } from './charts.jsx';

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const n = (v) => Number(v) || 0;
const count = (v) => n(v).toLocaleString('en-US');
const pctOf = (a, b) => {
  if (!n(b)) return '—';
  const p = (n(a) / n(b)) * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
const dayLabel = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const SOURCE_NAME = { direct: 'Direct or unknown', affiliate: 'Affiliate links', google: 'Google', x: 'X (Twitter)', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', telegram: 'Telegram', reddit: 'Reddit', discord: 'Discord' };

export default function GrowthPage() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState(null);
  const load = useCallback((x) => get(`/admin/growth?days=${x}`).then(setD).catch((e) => setD({ error: e.message })), []);
  useEffect(() => { load(days); }, [days, load]);
  if (!d) return <Loading />;
  if (d.error) return <Empty title="Couldn’t load growth numbers">{d.error}</Empty>;
  const f = d.funnel, rp = d.repeat;
  const period = `last ${days} days`;
  const funnel = [
    ['Visitors', f.visitors, null], ['Signed up', f.signups, [f.visitors, 'of visitors']], ['Bought a challenge', f.buyers, [f.signups, 'of sign-ups']],
    ['Bought again', f.returning_buyers, [f.buyers, 'of buyers']],
  ].map(([label, v, of]) => ({ label, value: n(v), sub: of && n(of[0]) ? `${pctOf(v, of[0])} ${of[1]}` : null }));
  const visits = d.daily.map((x) => ({ key: x.day, label: dayLabel(x.day), value: n(x.visitors), signups: x.signups }));

  return (
    <div className="ov">
      <header className="ov-head">
        <div><h1>Growth</h1><p>Where traders come from and what they buy</p></div>
        <div className="range" role="group" aria-label="Date range">
          {RANGES.map(([v, l]) => <button key={v} type="button" aria-pressed={days === v} className={days === v ? 'on' : ''} onClick={() => setDays(v)}>{l}</button>)}
        </div>
      </header>

      <div className="tiles">
        <div className="tile"><span className="tile-label">Visitors, {period}</span><span className="tile-value">{count(f.visitors)}</span><span className="tile-sub">People who opened the website</span></div>
        <div className="tile"><span className="tile-label">Sign-up rate</span><span className="tile-value">{pctOf(f.signups, f.visitors)}</span><span className="tile-sub">{count(f.signups)} sign-ups</span></div>
        <div className="tile"><span className="tile-label">Repeat buyers</span><span className="tile-value">{pctOf(rp.repeat_buyers, rp.buyers)}</span><span className="tile-sub">{count(rp.repeat_buyers)} of {count(rp.buyers)} buyers bought more than once, all time</span></div>
        <div className="tile"><span className="tile-label">Spent per buyer</span><span className="tile-value">{money(rp.avg_spent, 0)}</span><span className="tile-sub">{money(rp.repeat_revenue, 0)} came from repeat purchases, all time</span></div>
      </div>

      <div className="ov-row r-2 mt">
        <section className="dcard">
          <div className="dcard-head"><div><h3>From visit to purchase</h3><p>{period}</p></div></div>
          <BarList rows={funnel} format={count} empty="No visitors counted yet. Counting started with this update." />
        </section>
        <section className="dcard">
          <div className="dcard-head"><div><h3>Visitors per day</h3><p>{period}</p></div></div>
          <ColumnChart data={visits} format={(v) => count(Math.round(v))} tip={(a) => ({ value: `${count(a.value)} visitors`, label: `${a.label} · ${count(a.signups)} sign-ups` })} />
        </section>
      </div>

      <section className="dcard mt">
        <div className="dcard-head"><div><h3>Where they come from</h3><p>First place each visitor came from, {period}. Add ?utm_source=name to links you share to see them here.</p></div></div>
        {d.sources.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Source</th><th className="right">Visitors</th><th className="right">Sign-ups</th><th className="right">Sign-up rate</th><th className="right">Buyers</th><th className="right">Sales</th></tr></thead>
              <tbody>{d.sources.map((s) => (
                <tr key={s.source}>
                  <td><b>{SOURCE_NAME[s.source] || s.source}</b></td>
                  <td className="right">{count(s.visitors)}</td>
                  <td className="right">{count(s.signups)}</td>
                  <td className="right">{s.visitors ? pctOf(s.signups, s.visitors) : '—'}</td>
                  <td className="right">{count(s.buyers)}</td>
                  <td className="right">{money(s.revenue, 0)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="dash-empty">No visits counted yet in this period.</p>}
      </section>

      <div className="ov-row r-2 mt">
        <section className="dcard">
          <div className="dcard-head"><div><h3>Coupons</h3><p>Paid orders with each code, {period}</p></div><Link className="btn btn-quiet btn-sm" to="/dashboard/coupons">Manage</Link></div>
          {d.coupons.length ? (
            <table className="table">
              <thead><tr><th>Code</th><th className="right">Orders</th><th className="right">Sales</th><th className="right">Given away</th></tr></thead>
              <tbody>{d.coupons.map((c) => (
                <tr key={c.code}>
                  <td><b>{c.code}</b> <span className="faint">{c.percent_off}% off</span>{!c.active && <> <Badge tone="info">Off</Badge></>}</td>
                  <td className="right">{count(c.orders)}</td>
                  <td className="right">{money(c.revenue, 0)}</td>
                  <td className="right muted">{money(c.discount, 0)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="dash-empty">No coupons yet.</p>}
        </section>
        <section className="dcard">
          <div className="dcard-head"><div><h3>Affiliates</h3><p>Sales from people they referred, {period}</p></div><Link className="btn btn-quiet btn-sm" to="/dashboard/affiliates">Commissions</Link></div>
          {d.affiliates.length ? (
            <table className="table">
              <thead><tr><th>Affiliate</th><th className="right">Referred</th><th className="right">Paying</th><th className="right">Sales</th><th className="right">Owed</th></tr></thead>
              <tbody>{d.affiliates.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/dashboard/users/${a.id}`}><b>{a.name}</b></Link></td>
                  <td className="right">{count(a.referred)}</td>
                  <td className="right">{count(a.paying)}</td>
                  <td className="right">{money(a.revenue, 0)}</td>
                  <td className="right muted">{money(a.unpaid, 0)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="dash-empty">No one has signed up through an affiliate link yet.</p>}
        </section>
      </div>
    </div>
  );
}
