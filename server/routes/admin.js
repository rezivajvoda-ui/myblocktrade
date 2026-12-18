import { Router } from 'express';
import { many, one, q, getSettings, saveSettings } from '../db.js';
import { requireStaff, publicUser } from '../auth.js';
import { engine } from '../engine/engine.js';
import { markOrderPaid, grantAccount } from '../services.js';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { bad, notFound, forbidden, isEmail, randomCode } from '../util.js';
import { createUserToken, linkFor } from '../tokens.js';
import { riskFlags, cachedRiskFlags, flagsFor } from '../risk.js';
import { telegram, telegramReady, TELEGRAM_EVENTS } from '../notify.js';
import { grantAccount as grantFree } from '../services.js';
import { DEFAULT_SETTINGS } from '../defaults.js';

const r = Router();
r.use(requireStaff);

// managers run day-to-day work; money rules, free accounts, team roles and settings stay with admins
const ADMIN_ONLY = [
  ['PUT', /^\/settings$/], ['POST', /^\/programs/], ['PUT', /^\/programs/], ['POST', /^\/coupons/], ['PATCH', /^\/coupons/],
  ['POST', /^\/admins$/], ['POST', /^\/accounts\/grant$/], ['POST', /^\/accounts\/\d+\/(retry|reset|adjust)$/],
  ['POST', /^\/telegram\/test$/], ['POST', /^\/commissions\/\d+\/paid$/], ['POST', /^\/orders\/\d+\/mark-paid$/],
];
r.use((req, _res, next) => {
  if (req.user.role !== 'admin' && ADMIN_ONLY.some(([m, re]) => m === req.method && re.test(req.path))) return next(forbidden('Only admins can do this'));
  next();
});

// activity log: every successful change an admin makes is recorded (passwords and tokens are never stored)
r.use((req, res, next) => {
  if (req.method === 'GET') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.route) return;
    const body = { ...(req.body || {}) };
    for (const k of Object.keys(body)) if (/pass|token|secret/i.test(k)) delete body[k];
    q(`INSERT INTO admin_audit (admin_id, admin_email, method, route, params, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [req.user.id, req.user.email, req.method, req.route.path, JSON.stringify(req.params || {}), JSON.stringify(body).slice(0, 4000)]).catch((e) => console.warn('[audit]', e.message));
  });
  next();
});

r.get('/stats', async (_req, res) => {
  const s = await one(`
    SELECT
      (SELECT COALESCE(sum(amount),0) FROM orders WHERE status='paid') AS revenue,
      (SELECT COALESCE(sum(amount),0) FROM orders WHERE status='paid' AND paid_at > now() - interval '30 days') AS revenue_30d,
      (SELECT count(*)::int FROM orders WHERE status='paid' AND kind='challenge') AS challenges_sold,
      (SELECT count(*)::int FROM users WHERE role='trader') AS traders,
      (SELECT count(*)::int FROM accounts WHERE status='active' AND phase<>'funded') AS in_evaluation,
      (SELECT count(*)::int FROM accounts WHERE status='active' AND phase='funded') AS funded,
      (SELECT count(*)::int FROM accounts WHERE status='review') AS in_review,
      (SELECT count(*)::int FROM accounts WHERE status='awaiting_fee') AS awaiting_fee,
      (SELECT count(*)::int FROM accounts WHERE status='failed') AS failed,
      (SELECT count(*)::int FROM payouts WHERE status IN ('requested','approved')) AS payouts_pending,
      (SELECT COALESCE(sum(amount),0) FROM payouts WHERE status IN ('requested','approved')) AS payouts_pending_amount,
      (SELECT COALESCE(sum(amount),0) FROM payouts WHERE status='paid') AS payouts_paid,
      (SELECT COALESCE(sum(amount),0) FROM commissions WHERE status='pending') AS commissions_pending,
      (SELECT count(*)::int FROM positions WHERE status='open') AS open_positions
  `);
  const daily = await many(`
    SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(sum(o.amount),0) AS revenue, count(o.id)::int AS orders
    FROM generate_series(current_date - 29, current_date, interval '1 day') d
    LEFT JOIN orders o ON o.status='paid' AND o.paid_at::date = d::date
    GROUP BY d ORDER BY d`);
  const byProgram = await many(`
    SELECT p.name, count(o.id)::int AS orders, COALESCE(sum(o.amount),0) AS revenue
    FROM orders o JOIN programs p ON p.id=o.program_id WHERE o.status='paid' GROUP BY p.name ORDER BY revenue DESC`);
  res.json({ stats: s, daily, byProgram, engine: { loaded: engine.accounts.size } });
});

// ---------- managers' dashboard ----------
const num = (v) => Number(v) || 0;

// live numbers from the trading engine: open exposure, profit owed on funded accounts, accounts close to a floor
function engineSnapshot() {
  let openPositions = 0, exposure = 0, profitOwed = 0, fundedEquity = 0;
  const bySymbol = new Map();
  const near = [];
  for (const st of engine.accounts.values()) {
    const m = engine.metrics(st);
    const L = engine.limitsFor(st.acc);
    for (const p of m.positions) {
      openPositions++;
      const notional = Math.abs(num(p.qty) * num(p.mark));
      exposure += notional;
      const cur = bySymbol.get(p.symbol) || { symbol: p.symbol, notional: 0, positions: 0, long: 0, short: 0 };
      cur.notional += notional; cur.positions++; cur[p.side === 'short' ? 'short' : 'long'] += notional;
      bySymbol.set(p.symbol, cur);
    }
    if (st.acc.status !== 'active') continue;
    if (st.acc.phase === 'funded') {
      fundedEquity += m.equity;
      profitOwed += Math.max(0, m.equity - num(st.acc.account_size)) * (L.profit_split / 100);
    }
    const dailyRoom = Number.isFinite(L.dailyFloor) && L.dailyAmt > 0 ? (m.equity - L.dailyFloor) / L.dailyAmt : Infinity;
    const maxRoom = Number.isFinite(L.maxFloor) && L.maxAmt > 0 ? (m.equity - L.maxFloor) / L.maxAmt : Infinity;
    const room = Math.min(dailyRoom, maxRoom);
    if (room < 0.35) {
      near.push({ id: st.acc.id, login: st.acc.login, user_id: st.acc.user_id, phase: st.acc.phase, program: st.acc.program_name,
        size: num(st.acc.account_size), equity: m.equity, open: m.positions.length,
        room: Math.max(0, room), limit: dailyRoom <= maxRoom ? 'daily' : 'max' });
    }
  }
  near.sort((a, b) => a.room - b.room);
  return {
    openPositions, exposure, profitOwed, fundedEquity,
    bySymbol: [...bySymbol.values()].sort((a, b) => b.notional - a.notional).slice(0, 6),
    near: near.slice(0, 8),
  };
}

const ACTIVITY_SQL = `
  SELECT * FROM (
    SELECT 'signup' AS kind, u.created_at AS at, u.name AS who, NULL::bigint AS account_id, NULL::text AS login,
           NULL::numeric AS amount, NULL::text AS detail
      FROM users u WHERE u.role='trader'
    UNION ALL
    SELECT 'order', o.paid_at, u.name, o.account_id, NULL, o.amount,
           CASE WHEN o.kind='pass_fee' THEN 'Activation fee' WHEN o.kind='grant' THEN 'Free account' ELSE COALESCE(p.name,'Challenge') || ' · ' || to_char(o.account_size,'FM$999,999,999') END
      FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN programs p ON p.id=o.program_id WHERE o.status='paid' AND o.paid_at IS NOT NULL
    UNION ALL
    SELECT e.type, e.created_at, u.name, a.id, a.login, NULL, e.message
      FROM account_events e JOIN accounts a ON a.id=e.account_id JOIN users u ON u.id=a.user_id
      WHERE e.type IN ('phase_passed','review','awaiting_fee','funded','failed','payout','payout_paid','payout_rejected')
    UNION ALL
    SELECT 'trade', x.closed_at, u.name, a.id, a.login, x.pnl - x.fees, x.symbol || ' ' || x.side
      FROM positions x JOIN accounts a ON a.id=x.account_id JOIN users u ON u.id=a.user_id
      WHERE x.status='closed' AND x.closed_at > now() - interval '7 days'
  ) t WHERE at IS NOT NULL ORDER BY at DESC LIMIT $1`;

r.get('/dashboard', async (req, res) => {
  const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const P = [days];
  // range = the last N calendar days including today (UTC); prev = the N days before that
  const range = `>= current_date - ($1::int - 1)`;
  const prev = `>= current_date - (2 * $1::int - 1) AND paid_at::date < current_date - ($1::int - 1)`;

  const [sales, daily, byProgram, byCoin, traders, signups, funnel, passFail, failReasons, payouts, activity] = await Promise.all([
    one(`SELECT
        COALESCE(sum(amount) FILTER (WHERE paid_at::date ${range}),0) AS revenue,
        count(*) FILTER (WHERE paid_at::date ${range})::int AS orders,
        COALESCE(sum(discount) FILTER (WHERE paid_at::date ${range}),0) AS discounts,
        COALESCE(sum(amount) FILTER (WHERE paid_at::date ${prev}),0) AS prev_revenue,
        count(*) FILTER (WHERE paid_at::date ${prev})::int AS prev_orders,
        COALESCE(sum(amount) FILTER (WHERE paid_at::date = current_date),0) AS today_revenue,
        count(*) FILTER (WHERE paid_at::date = current_date)::int AS today_orders,
        COALESCE(sum(amount),0) AS all_revenue, count(*)::int AS all_orders
      FROM orders WHERE status='paid' AND kind<>'grant'`, P),
    many(`SELECT to_char(d,'YYYY-MM-DD') AS day, COALESCE(sum(o.amount),0) AS revenue, count(o.id)::int AS orders
      FROM generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d
      LEFT JOIN orders o ON o.status='paid' AND o.kind<>'grant' AND o.paid_at::date = d::date
      GROUP BY d ORDER BY d`, P),
    many(`SELECT COALESCE(p.name,'Other') AS name, count(o.id)::int AS orders, COALESCE(sum(o.amount),0) AS revenue
      FROM orders o LEFT JOIN programs p ON p.id=o.program_id
      WHERE o.status='paid' AND o.kind<>'grant' AND o.paid_at::date ${range} GROUP BY 1 ORDER BY revenue DESC`, P),
    many(`SELECT CASE WHEN provider='test' THEN 'Test' WHEN provider='admin' THEN 'Manual'
                      WHEN upper(pay_currency) LIKE 'USDT%' THEN 'USDT' WHEN upper(pay_currency) LIKE 'USDC%' THEN 'USDC'
                      WHEN upper(pay_currency) LIKE 'BTC%' THEN 'BTC' WHEN upper(pay_currency) LIKE 'ETH%' THEN 'ETH'
                      ELSE COALESCE(upper(pay_currency),'Other') END AS coin,
             count(*)::int AS orders, COALESCE(sum(amount),0) AS revenue
      FROM orders WHERE status='paid' AND kind<>'grant' AND paid_at::date ${range} GROUP BY 1 ORDER BY revenue DESC`, P),
    one(`SELECT
        (SELECT count(*)::int FROM users WHERE role='trader') AS traders,
        (SELECT count(*)::int FROM users WHERE role='trader' AND created_at::date ${range}) AS new_traders,
        (SELECT count(*)::int FROM users WHERE role='trader' AND created_at::date >= current_date - (2 * $1::int - 1) AND created_at::date < current_date - ($1::int - 1)) AS prev_new_traders,
        count(*) FILTER (WHERE status='active' AND phase='phase1')::int AS phase1,
        count(*) FILTER (WHERE status='active' AND phase='phase2')::int AS phase2,
        count(*) FILTER (WHERE status='review')::int AS review,
        count(*) FILTER (WHERE status='awaiting_fee')::int AS awaiting_fee,
        count(*) FILTER (WHERE status='active' AND phase='funded')::int AS funded,
        COALESCE(sum(account_size) FILTER (WHERE status='active' AND phase='funded'),0) AS funded_capital,
        COALESCE(sum(account_size) FILTER (WHERE status='active' AND phase<>'funded'),0) AS eval_capital,
        count(*) FILTER (WHERE status='failed' AND failed_at::date ${range})::int AS failed_range
      FROM accounts`, P),
    many(`SELECT to_char(d,'YYYY-MM-DD') AS day, count(u.id)::int AS n
      FROM generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d
      LEFT JOIN users u ON u.role='trader' AND u.created_at::date = d::date GROUP BY d ORDER BY d`, P),
    one(`SELECT count(*)::int AS started,
        count(*) FILTER (WHERE a.funded_at IS NOT NULL OR a.status IN ('review','awaiting_fee'))::int AS passed,
        count(*) FILTER (WHERE a.funded_at IS NOT NULL)::int AS funded,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM payouts p WHERE p.account_id=a.id AND p.status='paid'))::int AS paid_out
      FROM accounts a WHERE a.created_at::date ${range}`, P),
    one(`SELECT
        count(*) FILTER (WHERE e.type IN ('review','awaiting_fee') OR (e.type='phase_passed' AND e.message NOT LIKE '%started%'))::int AS passes,
        count(*) FILTER (WHERE e.type='failed' AND a.phase<>'funded')::int AS eval_fails,
        count(*) FILTER (WHERE e.type='failed' AND a.phase='funded')::int AS funded_breaches
      FROM account_events e JOIN accounts a ON a.id=e.account_id WHERE e.created_at::date ${range}`, P),
    many(`SELECT CASE WHEN e.message LIKE 'Daily loss%' THEN 'Daily loss limit' WHEN e.message LIKE 'Maximum loss%' THEN 'Max loss limit' ELSE 'Closed by admin' END AS reason,
             count(*)::int AS n
      FROM account_events e WHERE e.type='failed' AND e.created_at::date ${range} GROUP BY 1 ORDER BY n DESC`, P),
    one(`SELECT
        count(*) FILTER (WHERE status IN ('requested','approved'))::int AS pending,
        COALESCE(sum(amount) FILTER (WHERE status IN ('requested','approved')),0) AS pending_amount,
        count(*) FILTER (WHERE status='paid' AND processed_at::date ${range})::int AS paid_range,
        COALESCE(sum(amount) FILTER (WHERE status='paid' AND processed_at::date ${range}),0) AS paid_range_amount,
        COALESCE(sum(amount) FILTER (WHERE status='paid'),0) AS paid_all,
        COALESCE((SELECT sum(amount) FROM commissions WHERE status='pending'),0) AS commissions_pending
      FROM payouts`, P),
    many(ACTIVITY_SQL, [30]),
  ]);
  const [money, months, flags] = await Promise.all([
    one(`SELECT
        COALESCE((SELECT sum(amount) FROM payouts WHERE status='paid' AND processed_at::date >= current_date - (2 * $1::int - 1) AND processed_at::date < current_date - ($1::int - 1)),0) AS prev_payouts,
        COALESCE((SELECT sum(amount) FROM commissions WHERE created_at::date ${range}),0) AS commissions,
        COALESCE((SELECT sum(amount) FROM commissions WHERE created_at::date >= current_date - (2 * $1::int - 1) AND created_at::date < current_date - ($1::int - 1)),0) AS prev_commissions`, P),
    many(`SELECT to_char(m,'YYYY-MM') AS month,
        COALESCE((SELECT sum(amount) FROM orders WHERE status='paid' AND kind<>'grant' AND date_trunc('month', paid_at)=m),0) AS revenue,
        COALESCE((SELECT sum(amount) FROM payouts WHERE status='paid' AND date_trunc('month', processed_at)=m),0) AS payouts,
        COALESCE((SELECT sum(amount) FROM commissions WHERE date_trunc('month', created_at)=m),0) AS commissions
      FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m DESC`),
    cachedRiskFlags(0),
  ]);
  const net = (rev, pay, com) => Number(rev) - Number(pay) - Number(com);
  const firm = {
    revenue: Number(sales.revenue), payouts: Number(payouts.paid_range_amount), commissions: Number(money.commissions),
    net: net(sales.revenue, payouts.paid_range_amount, money.commissions),
    prev_net: net(sales.prev_revenue, money.prev_payouts, money.prev_commissions),
    payout_ratio: Number(sales.revenue) > 0 ? Number(payouts.paid_range_amount) / Number(sales.revenue) : null,
    months: months.map((m) => ({ ...m, net: net(m.revenue, m.payouts, m.commissions) })),
  };
  const topFlags = [...flags].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1)).slice(0, 6);
  const flagNames = topFlags.length ? Object.fromEntries((await many('SELECT id, name FROM users WHERE id = ANY($1)', [[...new Set(topFlags.map((f) => f.user_id))]])).map((u) => [Number(u.id), u.name])) : {};
  const flagSummary = { total: flags.length, high: flags.filter((f) => f.severity === 'high').length, top: topFlags.map((f) => ({ ...f, name: flagNames[f.user_id] || 'A trader' })) };

  res.json({ firm, flags: flagSummary, days, sales, daily, byProgram, byCoin, traders, signups, funnel, passFail, failReasons, payouts, activity, live: engineSnapshot(), at: new Date().toISOString() });
});

// lighter call the dashboard polls for the live feed
r.get('/live', async (_req, res) => {
  const [activity, counts] = await Promise.all([
    many(ACTIVITY_SQL, [30]),
    one(`SELECT
        (SELECT count(*)::int FROM accounts WHERE status='review') AS review,
        (SELECT count(*)::int FROM accounts WHERE status='awaiting_fee') AS awaiting_fee,
        (SELECT count(*)::int FROM payouts WHERE status IN ('requested','approved')) AS payouts,
        (SELECT COALESCE(sum(amount),0) FROM payouts WHERE status IN ('requested','approved')) AS payouts_amount,
        (SELECT count(*)::int FROM users WHERE kyc_status='pending') AS kyc`),
  ]);
  const flags = await cachedRiskFlags();
  res.json({ activity, counts: { ...counts, flags: new Set(flags.map((f) => f.user_id)).size }, live: engineSnapshot(), at: new Date().toISOString() });
});

// ---------- programs ----------
function cleanProgram(b) {
  const types = ['one_step', 'two_step', 'instant', 'pay_after_pass'];
  if (!b.name || !b.slug) throw bad('Name and slug are required');
  if (!types.includes(b.type)) throw bad('Invalid program type');
  const rules = b.rules || {};
  const phases = (rules.phases || []).map((p, i) => ({
    name: String(p.name || `Phase ${i + 1}`),
    profit_target: Number(p.profit_target) || 0,
    daily_loss: Number(p.daily_loss) || 0,
    max_loss: Number(p.max_loss) || 0,
    min_days: Math.max(0, Math.floor(Number(p.min_days) || 0)),
  }));
  const expected = { one_step: 1, two_step: 2, instant: 0, pay_after_pass: 1 }[b.type];
  if (phases.length !== expected) throw bad(`A ${b.type.replace(/_/g, ' ')} program needs ${expected} evaluation phase(s)`);
  if (phases.some((p) => p.profit_target <= 0)) throw bad('Every phase needs a profit target');
  const sizes = (b.sizes || []).map((s) => ({
    size: Number(s.size), price: Number(s.price), ...(b.type === 'pay_after_pass' ? { pass_fee: Number(s.pass_fee) || 0 } : {}),
  })).filter((s) => s.size > 0 && s.price >= 0).sort((a, z) => a.size - z.size);
  if (!sizes.length) throw bad('Add at least one account size');
  return {
    slug: String(b.slug).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40),
    name: String(b.name).slice(0, 60), type: b.type, tagline: b.tagline || '', description: b.description || '',
    active: b.active !== false, sort_order: Number(b.sort_order) || 0,
    rules: {
      phases,
      funded: { daily_loss: Number(rules.funded?.daily_loss) || 0, max_loss: Number(rules.funded?.max_loss) || 0 },
      drawdown: rules.drawdown === 'trailing' ? 'trailing' : 'static',
      max_leverage: Math.max(1, Math.min(200, Math.floor(Number(rules.max_leverage) || 1))),
      profit_split: Math.max(0, Math.min(100, Number(rules.profit_split) || 0)),
    },
    sizes,
  };
}

r.get('/programs', async (_req, res) => {
  res.json({ programs: await many('SELECT * FROM programs ORDER BY sort_order, id') });
});
r.post('/programs', async (req, res) => {
  const p = cleanProgram(req.body || {});
  const row = await one(
    `INSERT INTO programs (slug, name, type, tagline, description, active, sort_order, rules, sizes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [p.slug, p.name, p.type, p.tagline, p.description, p.active, p.sort_order, JSON.stringify(p.rules), JSON.stringify(p.sizes)],
  );
  res.json({ program: row });
});
r.put('/programs/:id', async (req, res) => {
  const p = cleanProgram(req.body || {});
  const row = await one(
    `UPDATE programs SET slug=$2, name=$3, type=$4, tagline=$5, description=$6, active=$7, sort_order=$8, rules=$9, sizes=$10, updated_at=now() WHERE id=$1 RETURNING *`,
    [req.params.id, p.slug, p.name, p.type, p.tagline, p.description, p.active, p.sort_order, JSON.stringify(p.rules), JSON.stringify(p.sizes)],
  );
  if (!row) throw notFound();
  res.json({ program: row, note: 'Changes apply to new purchases. Existing accounts keep the rules they were bought with.' });
});

// ---------- orders ----------
r.get('/orders', async (req, res) => {
  const status = req.query.status;
  const orders = await many(
    `SELECT o.*, u.email, u.name AS user_name, p.name AS program_name FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN programs p ON p.id=o.program_id
     ${status ? 'WHERE o.status=$1' : ''} ORDER BY o.id DESC LIMIT 500`,
    status ? [status] : [],
  );
  res.json({ orders });
});
r.post('/orders/:id/mark-paid', async (req, res) => {
  const out = await markOrderPaid(Number(req.params.id), { provider: 'admin' });
  res.json({ ok: true, accountId: out.accountId });
});
r.post('/orders/:id/cancel', async (req, res) => {
  await q(`UPDATE orders SET status='cancelled' WHERE id=$1 AND status='pending'`, [req.params.id]);
  res.json({ ok: true });
});

// ---------- accounts ----------
r.get('/accounts', async (req, res) => {
  const { status, phase, search } = req.query;
  const where = [];
  const params = [];
  if (status) { params.push(status); where.push(`a.status=$${params.length}`); }
  if (phase) { params.push(phase); where.push(`a.phase=$${params.length}`); }
  if (search) { params.push(`%${search}%`); where.push(`(a.login ILIKE $${params.length} OR u.email ILIKE $${params.length} OR u.name ILIKE $${params.length})`); }
  const rows = await many(
    `SELECT a.*, u.email, u.name AS user_name FROM accounts a JOIN users u ON u.id=a.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.updated_at DESC LIMIT 500`,
    params,
  );
  res.json({
    accounts: rows.map((a) => {
      const live = engine.accounts.get(Number(a.id));
      return { ...a, equity: live ? engine.metrics(live).equity : Number(a.equity), open_positions: live ? live.positions.length : 0 };
    }),
  });
});
r.get('/accounts/:id', async (req, res) => {
  const acc = await one('SELECT a.*, u.email, u.name AS user_name, u.country FROM accounts a JOIN users u ON u.id=a.user_id WHERE a.id=$1', [req.params.id]);
  if (!acc) throw notFound();
  const live = await engine.getView(acc.id);
  const trades = await many(`SELECT * FROM positions WHERE account_id=$1 AND status='closed' ORDER BY closed_at DESC LIMIT 500`, [acc.id]);
  const events = await many('SELECT * FROM account_events WHERE account_id=$1 ORDER BY id DESC', [acc.id]);
  const flags = flagsFor(await riskFlags(), { userId: acc.user_id, accountId: acc.id }).map((f) => f.message);
  res.json({ account: acc, live, trades, events, flags });
});
r.post('/accounts/:id/approve', async (req, res) => {
  const acc = await one('SELECT status FROM accounts WHERE id=$1', [req.params.id]);
  if (!acc) throw notFound();
  if (acc.status !== 'review') throw bad('Only accounts under review can be funded');
  await engine.fundAccount(Number(req.params.id));
  res.json({ ok: true });
});
r.post('/accounts/:id/fail', async (req, res) => {
  await engine.adminFail(Number(req.params.id), (req.body?.reason || 'Closed by admin').slice(0, 300));
  res.json({ ok: true });
});
r.post('/accounts/:id/note', async (req, res) => {
  if (!req.body?.message) throw bad('Message required');
  await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'admin_note',$2)`, [req.params.id, String(req.body.message).slice(0, 1000)]);
  res.json({ ok: true });
});
r.post('/accounts/grant', async (req, res) => {
  const { email, program_id, size } = req.body || {};
  const u = await one('SELECT id FROM users WHERE email=$1', [String(email || '').trim().toLowerCase()]);
  if (!u) throw bad('No user with that email');
  const out = await grantAccount({ userId: u.id, programId: Number(program_id), size: Number(size) });
  res.json({ ok: true, accountId: out.accountId });
});

// ---------- payouts ----------
r.get('/payouts', async (req, res) => {
  const payouts = await many(
    `SELECT p.*, u.email, u.name AS user_name, a.login, a.account_size FROM payouts p JOIN users u ON u.id=p.user_id JOIN accounts a ON a.id=p.account_id ORDER BY (p.status IN ('requested','approved')) DESC, p.id DESC LIMIT 500`,
  );
  const flags = await riskFlags();
  res.json({ payouts: payouts.map((p) => ({ ...p, flags: flagsFor(flags, { userId: p.user_id, accountId: p.account_id }).map((f) => f.message) })) });
});
r.post('/payouts/:id/approve', async (req, res) => {
  const p = await one(`UPDATE payouts SET status='approved', admin_note=$2 WHERE id=$1 AND status='requested' RETURNING *`, [req.params.id, req.body?.note || null]);
  if (!p) throw bad('Payout is not in requested state');
  res.json({ payout: p });
});
r.post('/payouts/:id/paid', async (req, res) => {
  const tx = String(req.body?.tx_hash || '').trim();
  if (!tx) throw bad('Enter the transaction hash');
  const p = await one(`UPDATE payouts SET status='paid', tx_hash=$2, processed_at=now() WHERE id=$1 AND status IN ('requested','approved') RETURNING *`, [req.params.id, tx]);
  if (!p) throw bad('Payout cannot be marked paid');
  await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'payout_paid',$2)`, [p.account_id, `Payout of $${Number(p.amount).toFixed(2)} sent`]);
  res.json({ payout: p });
});
r.post('/payouts/:id/reject', async (req, res) => {
  const p = await one(`UPDATE payouts SET status='rejected', admin_note=$2, processed_at=now() WHERE id=$1 AND status IN ('requested','approved') RETURNING *`, [req.params.id, req.body?.note || null]);
  if (!p) throw bad('Payout cannot be rejected');
  await engine.restoreProfit(p.account_id, Number(p.gross_profit));
  await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'payout_rejected',$2)`, [p.account_id, `Payout rejected${p.admin_note ? ': ' + p.admin_note : ''} — profit returned to the account`]);
  res.json({ payout: p });
});

// ---------- users ----------
r.get('/users', async (req, res) => {
  const search = req.query.search ? `%${req.query.search}%` : null;
  const users = await many(
    `SELECT u.*, (SELECT count(*)::int FROM accounts a WHERE a.user_id=u.id) AS accounts,
       (SELECT COALESCE(sum(amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='paid') AS spent,
       r.email AS referred_by_email
     FROM users u LEFT JOIN users r ON r.id=u.referred_by
     ${search ? 'WHERE u.email ILIKE $1 OR u.name ILIKE $1' : ''} ORDER BY u.id DESC LIMIT 500`,
    search ? [search] : [],
  );
  res.json({ users: users.map((u) => ({ ...publicUser(u), status: u.status, accounts: u.accounts, spent: u.spent, referred_by_email: u.referred_by_email, last_login_at: u.last_login_at })) });
});
r.patch('/users/:id', async (req, res) => {
  const { role, status } = req.body || {};
  if (Number(req.params.id) === req.user.id) throw bad('You cannot change your own role or status');
  if (role && !['trader', 'admin', 'manager'].includes(role)) throw bad('Invalid role');
  if (req.user.role !== 'admin') {
    if (role) throw forbidden('Only admins can change roles');
    const target = await one('SELECT role FROM users WHERE id=$1', [req.params.id]);
    if (target && target.role !== 'trader') throw forbidden('Managers can only suspend traders');
  }
  if (status && !['active', 'banned'].includes(status)) throw bad('Invalid status');
  const u = await one('UPDATE users SET role=COALESCE($2, role), status=COALESCE($3, status) WHERE id=$1 RETURNING *', [req.params.id, role || null, status || null]);
  if (!u) throw notFound();
  res.json({ user: publicUser(u) });
});

// add an admin by email: an existing account is promoted; a new one gets a one-time link to choose a password
r.post('/admins', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const role = req.body?.role === 'manager' ? 'manager' : 'admin';
  if (!isEmail(email)) throw bad('Enter a valid email address');
  let u = await one('SELECT * FROM users WHERE email=$1', [email]);
  if (u) {
    if (u.status !== 'active') throw bad('This account is suspended. Reactivate it first.');
    if (u.id === req.user.id) throw bad('That’s your own account');
    if (u.role !== role) u = await one('UPDATE users SET role=$2 WHERE id=$1 RETURNING *', [u.id, role]);
    return res.json({ user: publicUser(u), existing: true });
  }
  const hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10); // nobody knows this password; the link sets the real one
  u = await one(
    `INSERT INTO users (email, password_hash, name, role, referral_code) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [email, hash, name || email.split('@')[0], role, randomCode(8)],
  );
  const token = await createUserToken(u.id, 'setup', 24 * 7, req.user.id);
  res.json({ user: publicUser(u), existing: false, link: linkFor(req, token), expires: '7 days' });
});

// a one-time link that lets someone choose a new password (for anyone who forgot theirs)
r.post('/users/:id/password-link', async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id=$1', [req.params.id]);
  if (!u) throw notFound();
  if (req.user.role !== 'admin' && u.role !== 'trader') throw forbidden('Only admins can make links for team members');
  const token = await createUserToken(u.id, 'reset', 48, req.user.id);
  res.json({ link: linkFor(req, token), expires: '48 hours' });
});

// ---------- risk flags ----------
r.get('/risk', async (_req, res) => {
  const flags = await riskFlags();
  const ids = [...new Set(flags.map((f) => f.user_id))];
  const users = ids.length ? await many('SELECT id, name, email FROM users WHERE id = ANY($1)', [ids]) : [];
  const accIds = [...new Set(flags.map((f) => f.account_id).filter(Boolean))];
  const accs = accIds.length ? await many('SELECT id, login, status, phase FROM accounts WHERE id = ANY($1)', [accIds]) : [];
  const U = Object.fromEntries(users.map((u) => [u.id, u])), A = Object.fromEntries(accs.map((a) => [a.id, a]));
  res.json({ flags: flags.map((f) => ({ ...f, user: U[f.user_id] || null, account: A[f.account_id] || null })) });
});

// ---------- activity log ----------
r.get('/audit', async (req, res) => {
  const before = Number(req.query.before) || null;
  const rows = await many(
    `SELECT id, admin_id, admin_email, method, route, params, details, created_at FROM admin_audit ${before ? 'WHERE id < $1' : ''} ORDER BY id DESC LIMIT 100`,
    before ? [before] : [],
  );
  res.json({ entries: rows });
});

// ---------- trader profile ----------
r.get('/users/:id', async (req, res) => {
  const u = await one('SELECT u.*, r.email AS referred_by_email FROM users u LEFT JOIN users r ON r.id=u.referred_by WHERE u.id=$1', [req.params.id]);
  if (!u) throw notFound('User not found');
  const [accounts, orders, payouts, logins, linked] = await Promise.all([
    many('SELECT id, login, program_name, account_size, phase, status, balance, equity, created_at, funded_at, failed_at FROM accounts WHERE user_id=$1 ORDER BY id DESC', [u.id]),
    many(`SELECT o.id, o.kind, o.account_size, o.amount, o.status, o.provider, o.pay_currency, o.coupon_code, o.created_at, o.paid_at, p.name AS program FROM orders o LEFT JOIN programs p ON p.id=o.program_id WHERE o.user_id=$1 ORDER BY o.id DESC`, [u.id]),
    many(`SELECT p.id, p.amount, p.status, p.network, p.wallet_address, p.tx_hash, p.created_at, p.processed_at, a.login FROM payouts p JOIN accounts a ON a.id=p.account_id WHERE p.user_id=$1 ORDER BY p.id DESC`, [u.id]),
    many('SELECT ip, user_agent, created_at FROM user_logins WHERE user_id=$1 ORDER BY id DESC LIMIT 30', [u.id]),
    many(`SELECT DISTINCT o.id, o.name, o.email, l2.ip FROM user_logins l1 JOIN user_logins l2 ON l2.ip=l1.ip AND l2.user_id<>l1.user_id JOIN users o ON o.id=l2.user_id WHERE l1.user_id=$1`, [u.id]),
  ]);
  const flags = flagsFor(await riskFlags(), { userId: u.id });
  res.json({ user: { ...publicUser(u), status: u.status, last_login_at: u.last_login_at, referred_by_email: u.referred_by_email }, accounts, orders, payouts, logins, linked, flags });
});

// ---------- account tools ----------
const loadAcc = async (id) => {
  const a = await one('SELECT * FROM accounts WHERE id=$1', [id]);
  if (!a) throw notFound('Account not found');
  return a;
};
const hasOpen = async (id) => !!(await one(`SELECT 1 FROM positions WHERE account_id=$1 AND status='open' LIMIT 1`, [id]));

// a new free account with the same program and size
r.post('/accounts/:id/retry', async (req, res) => {
  const a = await loadAcc(req.params.id);
  if (!a.program_id) throw bad('This account has no program to copy');
  const out = await grantFree({ userId: a.user_id, programId: a.program_id, size: Number(a.account_size) });
  await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'admin_note',$2)`, [a.id, `Free retry given by ${req.user.email}`]);
  res.json({ ok: true, accountId: out?.accountId || out?.account_id || null });
});

// back to the starting balance in the same phase, trading again
r.post('/accounts/:id/reset', async (req, res) => {
  const a = await loadAcc(req.params.id);
  if (await hasOpen(a.id)) throw bad('Close the open positions first');
  if (a.status === 'review' || a.status === 'awaiting_fee') throw bad('This account is waiting for review or a fee. Approve or close it instead.');
  await engine.withLock(Number(a.id), async () => {
    await q(`UPDATE pending_orders SET status='cancelled', note='Account reset', updated_at=now() WHERE account_id=$1 AND status='pending'`, [a.id]);
    await q(`UPDATE accounts SET status='active', balance=account_size, equity=account_size, day_start_balance=account_size, high_water=account_size,
               trading_days=0, last_trade_day=NULL, phase_started_at=now(), fail_reason=NULL, failed_at=NULL, updated_at=now() WHERE id=$1`, [a.id]);
    await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'admin_note',$2)`, [a.id, `Account reset to ${Number(a.account_size).toFixed(2)} by ${req.user.email}${req.body?.reason ? ': ' + String(req.body.reason).slice(0, 300) : ''}`]);
    await engine.load(a.id);
  });
  engine.emitView?.(a.id);
  res.json({ ok: true });
});

// add or remove money (compensation, corrections)
r.post('/accounts/:id/adjust', async (req, res) => {
  const a = await loadAcc(req.params.id);
  const amount = Math.round(Number(req.body?.amount) * 100) / 100;
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (!Number.isFinite(amount) || amount === 0) throw bad('Enter an amount, for example 250 or -100');
  if (!reason) throw bad('Write a short reason');
  if (a.status !== 'active') throw bad('Only active accounts can be adjusted');
  if (Number(a.balance) + amount <= 0) throw bad('The balance can’t go below zero');
  await engine.withLock(Number(a.id), async () => {
    await q(`UPDATE accounts SET balance=balance+$2, equity=equity+$2, day_start_balance=day_start_balance+$2, high_water=GREATEST(high_water, balance+$2), updated_at=now() WHERE id=$1`, [a.id, amount]);
    await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'admin_note',$2)`, [a.id, `Balance ${amount > 0 ? '+' : '−'}$${Math.abs(amount).toFixed(2)} by ${req.user.email}: ${reason}`]);
    await engine.load(a.id);
  });
  engine.emitView?.(a.id);
  res.json({ ok: true });
});

// ---------- exports (CSV for Excel or Google Sheets) ----------
const csvCell = (v) => {
  if (v == null) return '';
  let s = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheets from running a cell as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const EXPORTS = {
  orders: `SELECT o.id, o.created_at, o.paid_at, o.status, o.kind, u.name, u.email, p.name AS program, o.account_size, o.list_price, o.discount, o.amount, o.coupon_code, o.provider, o.pay_currency, o.account_id
           FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN programs p ON p.id=o.program_id ORDER BY o.id DESC`,
  payouts: `SELECT p.id, p.created_at, p.processed_at, p.status, u.name, u.email, a.login AS account, p.gross_profit, p.split_pct, p.amount, p.network, p.wallet_address, p.tx_hash, p.admin_note
            FROM payouts p JOIN users u ON u.id=p.user_id JOIN accounts a ON a.id=p.account_id ORDER BY p.id DESC`,
  accounts: `SELECT a.id, a.login, a.created_at, u.name, u.email, a.program_name, a.account_size, a.phase, a.status, a.balance, a.equity, a.trading_days, a.funded_at, a.failed_at, a.fail_reason
             FROM accounts a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC`,
  users: `SELECT u.id, u.created_at, u.name, u.email, u.country, u.role, u.status, u.last_login_at,
            (SELECT count(*) FROM accounts a WHERE a.user_id=u.id) AS accounts,
            (SELECT COALESCE(sum(amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='paid') AS spent
          FROM users u ORDER BY u.id DESC`,
};
r.get('/export/:kind', async (req, res) => {
  const sql = EXPORTS[req.params.kind];
  if (!sql) throw notFound();
  const rows = await many(sql);
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const out = [cols.join(','), ...rows.map((row) => cols.map((c) => csvCell(row[c])).join(','))].join('\r\n');
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="my-block-trade-${req.params.kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\ufeff' + out);
});

// ---------- telegram ----------
r.get('/telegram', (_req, res) => res.json({ ready: telegramReady(), events: TELEGRAM_EVENTS }));
r.post('/telegram/test', async (req, res) => {
  if (!telegramReady()) throw bad('Add the TELEGRAM_BOT_TOKEN variable on Railway first');
  const out = await telegram('test', `👋 Test from the My Block Trade dashboard, sent by ${req.user.email}. Alerts are working.`);
  if (!out.sent) throw bad(out.errors?.length ? `Telegram said: ${out.errors.join('; ')}` : out.reason === 'no_chats' ? 'Add at least one chat ID and save first' : `Not sent (${out.reason})`);
  res.json({ sent: out.sent });
});

// ---------- ID checks ----------
r.get('/kyc', async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const rows = await many(
    `SELECT u.id, u.name, u.email, u.country, u.kyc_status, u.kyc_note, u.kyc_full_name, u.kyc_country, u.kyc_doc_type, u.kyc_submitted_at, u.kyc_reviewed_at,
       rv.email AS reviewed_by, array(SELECT kind FROM kyc_documents d WHERE d.user_id=u.id ORDER BY array_position(ARRAY['front','back','selfie'], kind)) AS docs,
       (SELECT count(*)::int FROM accounts a WHERE a.user_id=u.id AND a.phase='funded') AS funded
     FROM users u LEFT JOIN users rv ON rv.id=u.kyc_reviewed_by WHERE u.kyc_status=$1 ORDER BY u.kyc_submitted_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`, [status]);
  const counts = await one(`SELECT count(*) FILTER (WHERE kyc_status='pending')::int AS pending, count(*) FILTER (WHERE kyc_status='approved')::int AS approved, count(*) FILTER (WHERE kyc_status='rejected')::int AS rejected FROM users`);
  res.json({ checks: rows, counts });
});
r.get('/kyc/:userId/doc/:kind', async (req, res) => {
  const d = await one('SELECT mime, data FROM kyc_documents WHERE user_id=$1 AND kind=$2', [req.params.userId, req.params.kind]);
  if (!d) throw notFound();
  res.setHeader('content-type', d.mime);
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-disposition', 'inline');
  res.send(d.data);
});
r.post('/kyc/:userId/approve', async (req, res) => {
  const u = await one(`UPDATE users SET kyc_status='approved', kyc_note=NULL, kyc_reviewed_at=now(), kyc_reviewed_by=$2 WHERE id=$1 AND kyc_status='pending' RETURNING id`, [req.params.userId, req.user.id]);
  if (!u) throw bad('This ID check is not waiting for review');
  res.json({ ok: true });
});
r.post('/kyc/:userId/reject', async (req, res) => {
  const note = String(req.body?.note || '').trim().slice(0, 300);
  if (!note) throw bad('Tell the trader what to fix');
  const u = await one(`UPDATE users SET kyc_status='rejected', kyc_note=$3, kyc_reviewed_at=now(), kyc_reviewed_by=$2 WHERE id=$1 AND kyc_status='pending' RETURNING id`, [req.params.userId, req.user.id, note]);
  if (!u) throw bad('This ID check is not waiting for review');
  res.json({ ok: true });
});

// ---------- growth ----------
r.get('/growth', async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const P = [days];
  const range = `>= current_date - ($1::int - 1)`;
  const [funnel, daily, sources, repeat, coupons, affiliates] = await Promise.all([
    one(`SELECT
        (SELECT count(DISTINCT visitor)::int FROM page_views WHERE created_at::date ${range}) AS visitors,
        (SELECT count(*)::int FROM users WHERE role='trader' AND created_at::date ${range}) AS signups,
        (SELECT count(DISTINCT user_id)::int FROM orders WHERE status='paid' AND kind='challenge' AND paid_at::date ${range}) AS buyers,
        (SELECT count(*)::int FROM (SELECT user_id FROM orders WHERE status='paid' AND kind='challenge' GROUP BY user_id
            HAVING min(paid_at)::date ${range}) x) AS first_buyers,
        (SELECT count(DISTINCT o.user_id)::int FROM orders o WHERE o.status='paid' AND o.kind='challenge' AND o.paid_at::date ${range}
            AND EXISTS (SELECT 1 FROM orders e WHERE e.user_id=o.user_id AND e.status='paid' AND e.kind='challenge' AND e.paid_at < o.paid_at)) AS returning_buyers`, P),
    many(`SELECT to_char(d,'YYYY-MM-DD') AS day, (SELECT count(DISTINCT visitor)::int FROM page_views v WHERE v.created_at::date=d::date) AS visitors,
             (SELECT count(*)::int FROM users u WHERE u.role='trader' AND u.created_at::date=d::date) AS signups
      FROM generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d ORDER BY d`, P),
    many(`WITH v AS (SELECT DISTINCT ON (visitor) visitor, source FROM page_views WHERE created_at::date ${range} ORDER BY visitor, created_at),
          s AS (SELECT COALESCE(NULLIF(signup_source,''),'direct') AS source, id FROM users WHERE role='trader' AND created_at::date ${range}),
          b AS (SELECT COALESCE(NULLIF(u.signup_source,''),'direct') AS source, o.user_id, o.amount FROM orders o JOIN users u ON u.id=o.user_id
                WHERE o.status='paid' AND o.kind<>'grant' AND o.paid_at::date ${range})
          SELECT src AS source,
            (SELECT count(*)::int FROM v WHERE v.source=src) AS visitors,
            (SELECT count(*)::int FROM s WHERE s.source=src) AS signups,
            (SELECT count(DISTINCT user_id)::int FROM b WHERE b.source=src) AS buyers,
            (SELECT COALESCE(sum(amount),0) FROM b WHERE b.source=src) AS revenue
          FROM (SELECT source AS src FROM v UNION SELECT source FROM s UNION SELECT source FROM b) all_src
          ORDER BY revenue DESC, visitors DESC LIMIT 12`, P),
    one(`WITH per AS (SELECT user_id, count(*) AS n, sum(amount) AS spent, min(paid_at) AS first FROM orders WHERE status='paid' AND kind<>'grant' GROUP BY user_id)
         SELECT count(*)::int AS buyers, count(*) FILTER (WHERE n >= 2)::int AS repeat_buyers,
           COALESCE(avg(spent),0) AS avg_spent, COALESCE(sum(spent),0) AS total,
           COALESCE((SELECT sum(o.amount) FROM orders o JOIN per ON per.user_id=o.user_id WHERE o.status='paid' AND o.kind<>'grant' AND o.paid_at > per.first),0) AS repeat_revenue
         FROM per`),
    many(`SELECT c.code, c.percent_off, c.active, c.uses AS total_uses,
             count(o.id)::int AS orders, COALESCE(sum(o.amount),0) AS revenue, COALESCE(sum(o.discount),0) AS discount
      FROM coupons c LEFT JOIN orders o ON o.coupon_code=c.code AND o.status='paid' AND o.paid_at::date ${range}
      GROUP BY c.id ORDER BY revenue DESC, c.id DESC LIMIT 50`, P),
    many(`SELECT a.id, a.name, a.email,
             (SELECT count(*)::int FROM users r WHERE r.referred_by=a.id) AS referred,
             (SELECT count(DISTINCT o.user_id)::int FROM orders o JOIN users r ON r.id=o.user_id WHERE r.referred_by=a.id AND o.status='paid' AND o.kind<>'grant') AS paying,
             (SELECT COALESCE(sum(o.amount),0) FROM orders o JOIN users r ON r.id=o.user_id WHERE r.referred_by=a.id AND o.status='paid' AND o.kind<>'grant' AND o.paid_at::date ${range}) AS revenue,
             (SELECT COALESCE(sum(c.amount),0) FROM commissions c WHERE c.affiliate_user_id=a.id AND c.created_at::date ${range}) AS commission,
             (SELECT COALESCE(sum(c.amount),0) FROM commissions c WHERE c.affiliate_user_id=a.id AND c.status='pending') AS unpaid
      FROM users a WHERE EXISTS (SELECT 1 FROM users r WHERE r.referred_by=a.id)
      ORDER BY revenue DESC, referred DESC LIMIT 50`, P),
  ]);
  res.json({ days, funnel, daily, sources, repeat, coupons, affiliates });
});

// ---------- coupons ----------
r.get('/coupons', async (_req, res) => res.json({ coupons: await many('SELECT * FROM coupons ORDER BY id DESC') }));
r.post('/coupons', async (req, res) => {
  const { code, percent_off, max_uses, expires_at } = req.body || {};
  if (!code || !/^[A-Za-z0-9_-]{3,30}$/.test(code)) throw bad('Code must be 3–30 letters/numbers');
  const pct = Number(percent_off);
  if (!(pct > 0 && pct <= 100)) throw bad('Discount must be between 1 and 100%');
  const c = await one(
    `INSERT INTO coupons (code, percent_off, max_uses, expires_at) VALUES ($1,$2,$3,$4) ON CONFLICT (code) DO NOTHING RETURNING *`,
    [code.toUpperCase(), pct, max_uses ? Number(max_uses) : null, expires_at || null],
  );
  if (!c) throw bad('That code already exists');
  res.json({ coupon: c });
});
r.patch('/coupons/:id', async (req, res) => {
  const c = await one('UPDATE coupons SET active=$2 WHERE id=$1 RETURNING *', [req.params.id, !!req.body?.active]);
  res.json({ coupon: c });
});

// ---------- affiliates ----------
r.get('/commissions', async (_req, res) => {
  const rows = await many(
    `SELECT c.*, u.email AS affiliate_email, u.name AS affiliate_name, u.payout_wallet, u.payout_network, o.amount AS order_amount
     FROM commissions c JOIN users u ON u.id=c.affiliate_user_id JOIN orders o ON o.id=c.order_id ORDER BY (c.status='pending') DESC, c.id DESC LIMIT 500`,
  );
  res.json({ commissions: rows });
});
r.post('/commissions/:id/paid', async (req, res) => {
  await q(`UPDATE commissions SET status='paid', paid_at=now() WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
});

// ---------- settings ----------
r.get('/settings', async (_req, res) => res.json({ settings: await getSettings(), keys: Object.keys(DEFAULT_SETTINGS) }));
r.put('/settings', async (req, res) => {
  const patch = { ...(req.body || {}) };
  if (patch.symbols) {
    patch.symbols = [...new Set(String(Array.isArray(patch.symbols) ? patch.symbols.join(',') : patch.symbols).split(/[\s,]+/).map((s) => s.toUpperCase()).filter((s) => /^[A-Z0-9]{2,20}$/.test(s)))];
    if (!patch.symbols.length) throw bad('Keep at least one symbol');
  }
  if (patch.payout_networks && !Array.isArray(patch.payout_networks)) patch.payout_networks = String(patch.payout_networks).split(',').map((s) => s.trim()).filter(Boolean);
  for (const k of ['commission_pct', 'spread_bps', 'min_notional', 'affiliate_pct', 'payout_interval_days', 'min_payout', 'first_payout_after_days', 'day_reset_utc_hour']) {
    if (k in patch) patch[k] = Number(patch[k]) || 0;
  }
  if ('auto_fund' in patch) patch.auto_fund = !!patch.auto_fund;
  if ('require_kyc_for_payouts' in patch) patch.require_kyc_for_payouts = !!patch.require_kyc_for_payouts;
  if ('telegram_chat_ids' in patch) patch.telegram_chat_ids = String(patch.telegram_chat_ids || '').split(/[\s,]+/).filter((x) => /^-?\d{3,20}$|^@[A-Za-z0-9_]{4,40}$/.test(x)).join(', ');
  if ('telegram_events' in patch) patch.telegram_events = Object.fromEntries(Object.keys(TELEGRAM_EVENTS).map((k) => [k, !!(patch.telegram_events || {})[k]]));
  const s = await saveSettings(patch);
  await engine.reloadSettings();
  res.json({ settings: s });
});

export default r;
