// Risk flags: signs of one person behind several accounts, hedging between accounts, and profit from one lucky trade.
import { many } from './db.js';

const name = (u) => u || 'a trader';

export async function riskFlags() {
  const [shared, hedges, lucky] = await Promise.all([
    many(`SELECT l.ip, array_agg(DISTINCT l.user_id) AS users, array_agg(DISTINCT u.name) AS names
      FROM user_logins l JOIN users u ON u.id=l.user_id AND u.role='trader'
      WHERE l.created_at > now() - interval '90 days'
      GROUP BY l.ip HAVING count(DISTINCT l.user_id) > 1`),
    many(`SELECT p1.account_id AS a1, p2.account_id AS a2, x1.login AS l1, x2.login AS l2, x1.user_id AS u1, x2.user_id AS u2,
             p1.symbol, count(*)::int AS times, max(GREATEST(p1.opened_at, p2.opened_at)) AS last_at
      FROM positions p1
      JOIN positions p2 ON p2.symbol=p1.symbol AND p2.side<>p1.side AND p2.account_id>p1.account_id
           AND abs(extract(epoch FROM p2.opened_at - p1.opened_at)) < 300
      JOIN accounts x1 ON x1.id=p1.account_id JOIN accounts x2 ON x2.id=p2.account_id
      WHERE p1.opened_at > now() - interval '90 days'
        AND (x1.user_id=x2.user_id OR EXISTS (
          SELECT 1 FROM user_logins a JOIN user_logins b ON a.ip=b.ip WHERE a.user_id=x1.user_id AND b.user_id=x2.user_id))
      GROUP BY 1,2,3,4,5,6,7`),
    many(`SELECT p.account_id, a.login, a.user_id, a.account_size, sum(p.pnl - p.fees) AS total, max(p.pnl - p.fees) AS best, count(*)::int AS trades
      FROM positions p JOIN accounts a ON a.id=p.account_id
      WHERE p.status='closed'
      GROUP BY 1,2,3,4
      HAVING sum(p.pnl - p.fees) > a.account_size * 0.01 AND max(p.pnl - p.fees) > 0.5 * sum(p.pnl - p.fees)`),
  ]);

  const flags = [];
  for (const g of shared) {
    const users = g.users.map(Number);
    users.forEach((uid) => {
      const others = users.filter((x) => x !== uid);
      flags.push({ type: 'shared_ip', severity: 'high', user_id: uid, account_id: null, ip: g.ip,
        message: `Signs in from the same internet address as ${others.length} other trader${others.length === 1 ? '' : 's'}`, others });
    });
  }
  for (const h of hedges) {
    const same = Number(h.u1) === Number(h.u2);
    const msg = (other) => `${h.times} opposite ${h.symbol.replace('USDT', '/USDT')} trade${h.times === 1 ? '' : 's'} with ${other}${same ? ' (same trader)' : ' (linked trader)'}`;
    flags.push({ type: 'hedging', severity: 'high', user_id: Number(h.u1), account_id: Number(h.a1), message: msg(h.l2), other_account: Number(h.a2), at: h.last_at });
    flags.push({ type: 'hedging', severity: 'high', user_id: Number(h.u2), account_id: Number(h.a2), message: msg(h.l1), other_account: Number(h.a1), at: h.last_at });
  }
  for (const l of lucky) {
    const share = Math.round((Number(l.best) / Number(l.total)) * 100);
    flags.push({ type: 'one_trade', severity: 'medium', user_id: Number(l.user_id), account_id: Number(l.account_id),
      message: `One trade made ${share}% of the profit (${l.trades} trade${l.trades === 1 ? '' : 's'} in total)` });
  }
  return flags;
}

export const flagsFor = (flags, { userId, accountId }) =>
  flags.filter((f) => (accountId != null && f.account_id != null && f.account_id === Number(accountId)) || (userId != null && f.user_id === Number(userId) && (f.account_id == null || accountId == null)));

// the live poll asks often; recompute at most once a minute
let cache = { at: 0, flags: [] };
export async function cachedRiskFlags(maxAgeMs = 60000) {
  if (Date.now() - cache.at > maxAgeMs) cache = { at: Date.now(), flags: await riskFlags() };
  return cache.flags;
}
