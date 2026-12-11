import { Router } from 'express';
import { many, one, getSettings } from '../db.js';
import { requireAuth } from '../auth.js';
import { engine } from '../engine/engine.js';
import { createCheckout, markOrderPaid, PAYMENTS_MODE } from '../services.js';
import { bad, notFound } from '../util.js';

const r = Router();
r.use(requireAuth);

export const baseUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

// ---------- accounts ----------
r.get('/accounts', async (req, res) => {
  const rows = await many(
    `SELECT id, login, program_name, program_type, account_size, phase, status, balance, equity, trading_days, rules, fail_reason, created_at, funded_at
     FROM accounts WHERE user_id=$1 ORDER BY (status='active') DESC, created_at DESC`,
    [req.user.id],
  );
  const accounts = rows.map((a) => {
    const live = engine.accounts.get(Number(a.id));
    const L = engine.limitsFor(live ? live.acc : a);
    const equity = live ? engine.metrics(live).equity : Number(a.equity);
    return { ...a, equity, balance: live ? Number(live.acc.balance) : Number(a.balance), limits: L };
  });
  res.json({ accounts });
});

function tradeStats(trades) {
  const net = (t) => Number(t.pnl) - Number(t.fees);
  const wins = trades.filter((t) => net(t) > 0);
  const losses = trades.filter((t) => net(t) <= 0);
  const sum = (a) => a.reduce((s, t) => s + net(t), 0);
  const grossWin = sum(wins);
  const grossLoss = Math.abs(sum(losses));
  const byDay = {};
  for (const t of trades) {
    const d = new Date(t.closed_at).toISOString().slice(0, 10);
    byDay[d] = (byDay[d] || 0) + net(t);
  }
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    avgWin: wins.length ? grossWin / wins.length : 0,
    avgLoss: losses.length ? -grossLoss / losses.length : 0,
    profitFactor: grossLoss ? grossWin / grossLoss : grossWin ? Infinity : 0,
    best: trades.length ? Math.max(...trades.map(net)) : 0,
    worst: trades.length ? Math.min(...trades.map(net)) : 0,
    fees: trades.reduce((s, t) => s + Number(t.fees), 0),
    daily: Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b)).map(([day, pnl]) => ({ day, pnl })),
  };
}

r.get('/accounts/:id', async (req, res) => {
  const acc = await one('SELECT * FROM accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  if (!acc) throw notFound('Account not found');
  const view = await engine.getView(acc.id);
  const trades = await many(
    `SELECT id, phase, symbol, side, qty, entry_price, close_price, leverage, margin, pnl, fees, close_reason, opened_at, closed_at
     FROM positions WHERE account_id=$1 AND status='closed' ORDER BY closed_at DESC LIMIT 500`,
    [acc.id],
  );
  const phaseTrades = trades.filter((t) => t.phase === acc.phase);
  const events = await many('SELECT type, message, created_at FROM account_events WHERE account_id=$1 ORDER BY id DESC LIMIT 50', [acc.id]);
  const payouts = await many('SELECT id, amount, gross_profit, status, network, tx_hash, created_at, processed_at FROM payouts WHERE account_id=$1 ORDER BY id DESC', [acc.id]);
  const s = await getSettings();
  let payoutEligibleAt = null;
  if (acc.phase === 'funded' && acc.funded_at) {
    const since = acc.last_payout_at || acc.funded_at;
    const wait = acc.last_payout_at ? s.payout_interval_days : s.first_payout_after_days;
    payoutEligibleAt = new Date(new Date(since).getTime() + wait * 86400000);
  }
  let passFee = null;
  if (acc.status === 'awaiting_fee') {
    const program = await one('SELECT sizes FROM programs WHERE id=$1', [acc.program_id]);
    passFee = Number((program?.sizes || []).find((x) => Number(x.size) === Number(acc.account_size))?.pass_fee || 0);
  }
  res.json({
    account: { ...acc, rules: acc.rules },
    live: view,
    trades,
    stats: tradeStats(phaseTrades),
    events,
    payouts,
    payoutEligibleAt,
    passFee,
  });
});

r.get('/accounts/:id/orders-history', async (req, res) => {
  const acc = await one('SELECT id FROM accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  if (!acc) throw notFound('Account not found');
  const orders = await many(`SELECT * FROM pending_orders WHERE account_id=$1 ORDER BY id DESC LIMIT 200`, [acc.id]);
  res.json({ orders });
});

// ---------- trading ----------
r.post('/trade/:id/order', async (req, res) => {
  res.json(await engine.placeOrder(req.params.id, req.user.id, req.body || {}));
});
r.post('/trade/:id/positions/:pid/close', async (req, res) => {
  res.json(await engine.closeByUser(req.params.id, req.user.id, req.params.pid));
});
r.patch('/trade/:id/positions/:pid', async (req, res) => {
  res.json(await engine.modifyPosition(req.params.id, req.user.id, req.params.pid, req.body || {}));
});
r.delete('/trade/:id/orders/:oid', async (req, res) => {
  res.json(await engine.cancelOrder(req.params.id, req.user.id, req.params.oid));
});
r.post('/trade/:id/close-all', async (req, res) => {
  res.json(await engine.closeAll(req.params.id, req.user.id));
});

// ---------- checkout / orders ----------
r.post('/checkout', async (req, res) => {
  const { program_id, size, coupon } = req.body || {};
  if (!program_id || !size) throw bad('Choose a program and account size');
  const out = await createCheckout({ user: req.user, programId: program_id, size, coupon, baseUrl: baseUrl(req) });
  res.json(out);
});

r.post('/accounts/:id/pass-fee', async (req, res) => {
  const out = await createCheckout({ user: req.user, kind: 'pass_fee', accountId: Number(req.params.id), baseUrl: baseUrl(req) });
  res.json(out);
});

r.get('/orders', async (req, res) => {
  const orders = await many(
    `SELECT o.*, p.name AS program_name FROM orders o LEFT JOIN programs p ON p.id=o.program_id WHERE o.user_id=$1 ORDER BY o.id DESC`,
    [req.user.id],
  );
  res.json({ orders });
});

r.get('/orders/:id', async (req, res) => {
  const order = await one(
    `SELECT o.*, p.name AS program_name FROM orders o LEFT JOIN programs p ON p.id=o.program_id WHERE o.id=$1 AND o.user_id=$2`,
    [req.params.id, req.user.id],
  );
  if (!order) throw notFound('Order not found');
  res.json({ order, paymentsMode: PAYMENTS_MODE() });
});

// Test mode only (no payment provider configured): simulate a successful payment
r.post('/orders/:id/simulate-payment', async (req, res) => {
  if (PAYMENTS_MODE() !== 'test') throw bad('Test payments are disabled');
  const order = await one('SELECT * FROM orders WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  if (!order) throw notFound('Order not found');
  if (order.provider !== 'test') throw bad('Not a test order');
  const out = await markOrderPaid(order.id, { provider: 'test', payCurrency: 'TEST' });
  res.json({ ok: true, accountId: out.accountId });
});

// ---------- payouts ----------
r.get('/payouts', async (req, res) => {
  const payouts = await many(
    `SELECT p.*, a.login, a.account_size FROM payouts p JOIN accounts a ON a.id=p.account_id WHERE p.user_id=$1 ORDER BY p.id DESC`,
    [req.user.id],
  );
  res.json({ payouts });
});

r.post('/payouts', async (req, res) => {
  const { account_id, wallet_address, network } = req.body || {};
  const acc = await one('SELECT id FROM accounts WHERE id=$1 AND user_id=$2', [account_id, req.user.id]);
  if (!acc) throw notFound('Account not found');
  const payout = await engine.requestPayout(acc.id, req.user.id, { wallet_address, network });
  res.json({ payout });
});

// ---------- affiliate ----------
r.get('/affiliate', async (req, res) => {
  const s = await getSettings();
  const referrals = await one('SELECT count(*)::int AS n FROM users WHERE referred_by=$1', [req.user.id]);
  const commissions = await many(
    `SELECT c.id, c.amount, c.status, c.created_at, o.amount AS order_amount, u.name AS buyer
     FROM commissions c JOIN orders o ON o.id=c.order_id JOIN users u ON u.id=o.user_id
     WHERE c.affiliate_user_id=$1 ORDER BY c.id DESC LIMIT 200`,
    [req.user.id],
  );
  const total = commissions.reduce((a, c) => a + Number(c.amount), 0);
  const pending = commissions.filter((c) => c.status === 'pending').reduce((a, c) => a + Number(c.amount), 0);
  res.json({
    code: req.user.referral_code,
    link: `${baseUrl(req)}/?ref=${req.user.referral_code}`,
    pct: s.affiliate_pct,
    referrals: referrals.n,
    total,
    pending,
    commissions: commissions.map((c) => ({ ...c, buyer: c.buyer ? c.buyer.split(' ')[0] : 'Trader' })),
  });
});

export default r;
