import { Router } from 'express';
import { many, one, q, getSettings } from '../db.js';
import { priceFeed } from '../engine/prices.js';
import { engine } from '../engine/engine.js';
import { maskName } from '../util.js';
import { quoteOrder, PAYMENTS_MODE } from '../services.js';

const r = Router();

const PUBLIC_SETTING_KEYS = ['brand_name', 'support_email', 'telegram_url', 'x_url', 'discord_url', 'company_name', 'company_address',
  'commission_pct', 'affiliate_pct', 'payout_interval_days', 'first_payout_after_days', 'min_payout', 'payout_networks', 'announcement', 'min_notional', 'symbols'];

r.get('/config', async (_req, res) => {
  const s = await getSettings();
  const pub = Object.fromEntries(PUBLIC_SETTING_KEYS.map((k) => [k, s[k]]));
  res.json({ settings: pub, paymentsMode: PAYMENTS_MODE(), priceFeed: priceFeed.mode });
});

// anonymous visit counter for the growth funnel
r.post('/track', async (req, res) => {
  const { visitor, path, source } = req.body || {};
  if (typeof visitor === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(visitor) && typeof path === 'string' && path.startsWith('/') && !path.startsWith('/dashboard') && !path.startsWith('/app')) {
    const src = String(source || 'direct').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60) || 'direct';
    await q('INSERT INTO page_views (visitor, path, source) VALUES ($1,$2,$3)', [visitor, path.slice(0, 200), src]).catch(() => {});
  }
  res.status(204).end();
});

r.get('/programs', async (_req, res) => {
  const programs = await many('SELECT id, slug, name, type, tagline, description, rules, sizes, sort_order FROM programs WHERE active ORDER BY sort_order, id');
  res.json({ programs });
});

// Honest, live platform numbers (no invented stats)
r.get('/stats', async (_req, res) => {
  const row = await one(`
    SELECT
      (SELECT count(*)::int FROM users WHERE role='trader') AS traders,
      (SELECT count(*)::int FROM accounts WHERE phase='funded' AND status='active') AS funded_accounts,
      (SELECT COALESCE(sum(amount),0) FROM payouts WHERE status='paid') AS paid_out,
      (SELECT count(*)::int FROM positions WHERE opened_at > now() - interval '24 hours') AS trades_24h
  `);
  const s = await getSettings();
  res.json({ ...row, instruments: s.symbols.length });
});

r.get('/leaderboard', async (_req, res) => {
  const rows = await many(`
    SELECT a.id, a.account_size, a.program_name, a.phase, a.status, a.balance, a.equity, a.trading_days, u.name, u.country,
      (SELECT count(*)::int FROM positions p WHERE p.account_id=a.id AND p.status='closed' AND p.phase=a.phase) AS trades
    FROM accounts a JOIN users u ON u.id=a.user_id
    WHERE a.status IN ('active','review','awaiting_fee') AND u.role='trader'
    ORDER BY ((a.equity - a.account_size) / a.account_size) DESC
    LIMIT 50`);
  res.json({
    leaders: rows
      .filter((x) => Number(x.equity) > Number(x.account_size))
      .map((x, i) => ({
        rank: i + 1,
        name: maskName(x.name),
        country: x.country,
        program: x.program_name,
        size: Number(x.account_size),
        phase: x.phase,
        profit: Number(x.equity) - Number(x.account_size),
        profitPct: ((Number(x.equity) - Number(x.account_size)) / Number(x.account_size)) * 100,
        trades: x.trades,
      })),
  });
});

r.post('/quote', async (req, res) => {
  const { program_id, size, coupon } = req.body || {};
  const qd = await quoteOrder({ programId: program_id, size, coupon });
  res.json({ list: qd.list, discount: qd.discount, amount: qd.amount, coupon: qd.coupon ? { code: qd.coupon.code, percent_off: qd.coupon.percent_off } : null });
});

r.get('/market/tickers', (_req, res) => {
  const snap = priceFeed.snapshot();
  const tickers = engine.settings.symbols.map((s) => {
    const p = snap[s];
    return p ? { symbol: s, bid: p.bid, ask: p.ask, last: p.last, change: p.open24 ? ((p.last - p.open24) / p.open24) * 100 : 0, high: p.high24, low: p.low24, vol: p.vol24 } : { symbol: s };
  });
  res.json({ tickers, connected: priceFeed.connected, mode: priceFeed.mode });
});

r.get('/market/klines', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT').toUpperCase();
  if (!engine.settings.symbols.includes(symbol)) return res.status(400).json({ error: 'Unknown symbol' });
  const candles = await priceFeed.klines(symbol, String(req.query.interval || '1m'), Number(req.query.limit) || 300);
  res.json({ candles });
});

export default r;
