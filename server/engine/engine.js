// Demo trading engine: executes orders against live prices, tracks equity,
// enforces challenge rules (daily loss, max loss, profit target, min days) and moves accounts between phases.
import { EventEmitter } from 'node:events';
import { q, one, many, tx, getSettings } from '../db.js';
import { priceFeed } from './prices.js';
import { bad, forbidden, notFound, utcDay } from '../util.js';
import { alert } from '../notify.js';

const whoOf = async (acc) => (await one('SELECT name FROM users WHERE id=$1', [acc.user_id]).catch(() => null))?.name || 'A trader';
const sizeOf = (acc) => `$${Number(acc.account_size).toLocaleString('en-US')}`;

const TICK_MS = 500;
const MAX_OPEN_POSITIONS = 50;
const MAX_PENDING_ORDERS = 50;

class Engine extends EventEmitter {
  constructor() {
    super();
    this.accounts = new Map(); // id -> { acc, positions: [], orders: [] }
    this.locks = new Map();
    this.currentDay = null;
    this.settings = null;
  }

  // ---------- lifecycle ----------
  async init() {
    this.settings = await getSettings();
    priceFeed.setSymbols(this.settings.symbols);
    priceFeed.start();
    this.currentDay = utcDay(new Date(), this.settings.day_reset_utc_hour);
    const rows = await many(`SELECT id FROM accounts WHERE status='active'`);
    for (const r of rows) await this.load(r.id);
    console.log(`[engine] loaded ${this.accounts.size} active accounts`);
    this.loop();
    setInterval(() => this.flushEquity().catch((e) => console.error('[engine] flush', e)), 10000);
    setInterval(() => this.checkDayRollover().catch((e) => console.error('[engine] rollover', e)), 20000);
  }

  async reloadSettings() {
    this.settings = await getSettings();
    priceFeed.setSymbols(this.settings.symbols);
  }

  async withLock(id, fn) {
    const prev = this.locks.get(id) || Promise.resolve();
    let release;
    const mine = new Promise((r) => { release = r; });
    const chained = prev.then(() => mine);
    this.locks.set(id, chained);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(id) === chained) this.locks.delete(id);
    }
  }

  async load(id) {
    const acc = await one('SELECT * FROM accounts WHERE id=$1', [id]);
    if (!acc || acc.status !== 'active') {
      this.accounts.delete(Number(id));
      return null;
    }
    const positions = await many(`SELECT * FROM positions WHERE account_id=$1 AND status='open' ORDER BY id`, [id]);
    const orders = await many(`SELECT * FROM pending_orders WHERE account_id=$1 AND status='pending' ORDER BY id`, [id]);
    const st = { acc, positions, orders };
    this.accounts.set(Number(id), st);
    return st;
  }

  async loop() {
    const started = Date.now();
    try {
      for (const [id, st] of this.accounts) {
        if (!st.positions.length && !st.orders.length) continue;
        await this.withLock(id, () => this.evaluate(id));
      }
    } catch (e) {
      console.error('[engine] tick error', e);
    }
    setTimeout(() => this.loop(), Math.max(50, TICK_MS - (Date.now() - started)));
  }

  // ---------- pricing helpers ----------
  quote(symbol) {
    const p = priceFeed.get(symbol);
    if (!p || !p.bid || !p.ask) return null;
    const m = (this.settings?.spread_bps || 0) / 20000;
    return { bid: p.bid * (1 - m), ask: p.ask * (1 + m), ts: p.ts };
  }

  markPrice(pos) {
    const qt = this.quote(pos.symbol);
    if (!qt) return pos.entry_price;
    return pos.side === 'long' ? qt.bid : qt.ask;
  }

  posPnl(pos, mark = this.markPrice(pos)) {
    return pos.side === 'long' ? (mark - pos.entry_price) * pos.qty : (pos.entry_price - mark) * pos.qty;
  }

  rulesFor(acc) {
    const R = acc.rules || {};
    const funded = acc.phase === 'funded';
    const ph = funded ? null : (R.phases || [])[acc.phase === 'phase2' ? 1 : 0] || {};
    const r = funded ? R.funded || {} : ph;
    return {
      phaseName: funded ? 'Funded' : ph.name || 'Evaluation',
      funded,
      daily_loss: Number(r.daily_loss) || 0,
      max_loss: Number(r.max_loss) || 0,
      profit_target: funded ? null : Number(ph.profit_target) || 0,
      min_days: funded ? 0 : Number(ph.min_days) || 0,
      drawdown: R.drawdown === 'trailing' ? 'trailing' : 'static',
      max_leverage: Math.max(1, Number(R.max_leverage) || 1),
      profit_split: Number(R.profit_split) || 0,
    };
  }

  limitsFor(acc) {
    const r = this.rulesFor(acc);
    const size = Number(acc.account_size);
    const dailyAmt = (size * r.daily_loss) / 100;
    const maxAmt = (size * r.max_loss) / 100;
    const dailyFloor = r.daily_loss > 0 ? Number(acc.day_start_balance) - dailyAmt : -Infinity;
    let maxFloor = r.max_loss > 0 ? size - maxAmt : -Infinity;
    if (r.max_loss > 0 && r.drawdown === 'trailing') maxFloor = Math.min(Number(acc.high_water) - maxAmt, size);
    const targetBalance = r.profit_target ? size * (1 + r.profit_target / 100) : null;
    return { ...r, size, dailyAmt, maxAmt, dailyFloor, maxFloor, targetBalance };
  }

  metrics(st) {
    let unrealized = 0;
    let usedMargin = 0;
    const positions = st.positions.map((p) => {
      const mark = this.markPrice(p);
      const pnl = this.posPnl(p, mark);
      unrealized += pnl;
      usedMargin += Number(p.margin);
      return { ...p, mark, pnl };
    });
    const balance = Number(st.acc.balance);
    const equity = balance + unrealized;
    return { balance, equity, unrealized, usedMargin, freeMargin: equity - usedMargin, positions };
  }

  // Full live view of an account for the dashboard / terminal
  view(st) {
    const m = this.metrics(st);
    const L = this.limitsFor(st.acc);
    return {
      id: st.acc.id,
      login: st.acc.login,
      phase: st.acc.phase,
      status: st.acc.status,
      balance: m.balance,
      equity: m.equity,
      unrealized: m.unrealized,
      usedMargin: m.usedMargin,
      freeMargin: m.freeMargin,
      dayStartBalance: Number(st.acc.day_start_balance),
      highWater: Number(st.acc.high_water),
      tradingDays: st.acc.trading_days,
      limits: L,
      positions: m.positions,
      orders: st.orders,
      ts: Date.now(),
    };
  }

  async getView(accountId) {
    const st = this.accounts.get(Number(accountId));
    if (st) return this.view(st);
    // inactive account: build from DB
    const acc = await one('SELECT * FROM accounts WHERE id=$1', [accountId]);
    if (!acc) return null;
    const L = this.limitsFor(acc);
    return {
      id: acc.id, login: acc.login, phase: acc.phase, status: acc.status,
      balance: Number(acc.balance), equity: Number(acc.equity), unrealized: 0, usedMargin: 0,
      freeMargin: Number(acc.equity), dayStartBalance: Number(acc.day_start_balance), highWater: Number(acc.high_water),
      tradingDays: acc.trading_days, limits: L, positions: [], orders: [], ts: Date.now(),
    };
  }

  // ---------- the per-tick evaluation ----------
  async evaluate(id) {
    const st = this.accounts.get(id);
    if (!st) return;

    // 1) pending limit orders
    for (const o of [...st.orders]) {
      const qt = this.quote(o.symbol);
      if (!qt) continue;
      const hit = o.side === 'long' ? qt.ask <= Number(o.price) : qt.bid >= Number(o.price);
      if (!hit) continue;
      const fillPrice = o.side === 'long' ? qt.ask : qt.bid;
      try {
        await this.openPosition(st, { symbol: o.symbol, side: o.side, notional: Number(o.notional), leverage: o.leverage, sl: o.sl, tp: o.tp }, fillPrice);
        await q(`UPDATE pending_orders SET status='filled', updated_at=now() WHERE id=$1`, [o.id]);
      } catch (e) {
        await q(`UPDATE pending_orders SET status='cancelled', note=$2, updated_at=now() WHERE id=$1`, [o.id, `Not filled: ${e.message}`]);
      }
      st.orders = st.orders.filter((x) => x.id !== o.id);
      this.emitStatus(st, 'order');
    }

    // 2) stop loss / take profit
    let closedAny = false;
    for (const p of [...st.positions]) {
      const qt = this.quote(p.symbol);
      if (!qt) continue;
      const px = p.side === 'long' ? qt.bid : qt.ask;
      const sl = p.sl != null ? Number(p.sl) : null;
      const tp = p.tp != null ? Number(p.tp) : null;
      let reason = null;
      if (p.side === 'long') {
        if (sl && px <= sl) reason = 'sl';
        else if (tp && px >= tp) reason = 'tp';
      } else {
        if (sl && px >= sl) reason = 'sl';
        else if (tp && px <= tp) reason = 'tp';
      }
      if (reason) {
        await this.closePosition(st, p, px, reason);
        closedAny = true;
      }
    }

    // 3) rule breaches (equity based, checked every tick)
    const m = this.metrics(st);
    st.acc.equity = m.equity;
    const L = this.limitsFor(st.acc);
    if (m.equity <= L.dailyFloor) {
      await this.failAccount(st, `Daily loss limit breached (equity ${m.equity.toFixed(2)} ≤ ${L.dailyFloor.toFixed(2)})`);
      return;
    }
    if (m.equity <= L.maxFloor) {
      await this.failAccount(st, `Maximum loss limit breached (equity ${m.equity.toFixed(2)} ≤ ${L.maxFloor.toFixed(2)})`);
      return;
    }

    if (closedAny) await this.checkTarget(st);
    this.emitView(id);
  }

  // ---------- trading primitives (call inside lock) ----------
  async openPosition(st, { symbol, side, notional, leverage, sl, tp }, price) {
    const settings = this.settings;
    const qty = notional / price;
    const margin = notional / leverage;
    const fee = (notional * Number(settings.commission_pct || 0)) / 100;
    const m = this.metrics(st);
    if (margin + fee > m.freeMargin) throw bad(`Insufficient free margin (needs ${(margin + fee).toFixed(2)}, free ${m.freeMargin.toFixed(2)})`);
    if (st.positions.length >= MAX_OPEN_POSITIONS) throw bad(`Maximum ${MAX_OPEN_POSITIONS} open positions`);

    const today = utcDay(new Date(), settings.day_reset_utc_hour);
    const acc = st.acc;
    const newDay = acc.last_trade_day !== today;
    const pos = await tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO positions (account_id, phase, symbol, side, qty, entry_price, leverage, margin, sl, tp, fees)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [acc.id, acc.phase, symbol, side, qty, price, leverage, margin, sl || null, tp || null, fee],
      );
      await c.query(
        `UPDATE accounts SET balance = balance - $2, trading_days = trading_days + $3, last_trade_day = $4, updated_at = now() WHERE id=$1`,
        [acc.id, fee, newDay ? 1 : 0, today],
      );
      return rows[0];
    });
    acc.balance = Number(acc.balance) - fee;
    if (newDay) {
      acc.trading_days += 1;
      acc.last_trade_day = today;
    }
    st.positions.push(pos);
    return pos;
  }

  async closePosition(st, p, price, reason) {
    const acc = st.acc;
    const gross = this.posPnl(p, price);
    const closeFee = (Number(p.qty) * price * Number(this.settings.commission_pct || 0)) / 100;
    const newBalance = Number(acc.balance) + gross - closeFee;
    const newHigh = Math.max(Number(acc.high_water), newBalance);
    st.positions = st.positions.filter((x) => x.id !== p.id);
    const equity = st.positions.length ? newBalance + st.positions.reduce((s, x) => s + this.posPnl(x), 0) : newBalance;
    await tx(async (c) => {
      await c.query(
        `UPDATE positions SET status='closed', close_price=$2, pnl=$3, fees=fees+$4, close_reason=$5, closed_at=now() WHERE id=$1`,
        [p.id, price, gross, closeFee, reason],
      );
      await c.query(`UPDATE accounts SET balance=$2, high_water=$3, equity=$4, updated_at=now() WHERE id=$1`, [acc.id, newBalance, newHigh, equity]);
    });
    acc.balance = newBalance;
    acc.high_water = newHigh;
    acc.equity = equity;
    return { gross, closeFee };
  }

  async failAccount(st, reason) {
    const acc = st.acc;
    for (const p of [...st.positions]) {
      const px = this.markPrice(p);
      await this.closePosition(st, p, px, 'breach');
    }
    await q(`UPDATE pending_orders SET status='cancelled', note='Account failed', updated_at=now() WHERE account_id=$1 AND status='pending'`, [acc.id]);
    st.orders = [];
    await q(`UPDATE accounts SET status='failed', fail_reason=$2, failed_at=now(), equity=balance, updated_at=now() WHERE id=$1`, [acc.id, reason]);
    await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'failed',$2)`, [acc.id, reason]);
    whoOf(acc).then((n) => alert('failed', `❌ ${n}'s account ${acc.login} (${acc.program_name} ${sizeOf(acc)}) stopped: ${reason}`));
    acc.status = 'failed';
    acc.fail_reason = reason;
    this.accounts.delete(Number(acc.id));
    console.log(`[engine] account ${acc.login} failed: ${reason}`);
    this.emitStatus(st, 'failed');
  }

  async checkTarget(st) {
    const acc = st.acc;
    const L = this.limitsFor(acc);
    if (L.funded || !L.targetBalance) return;
    if (st.positions.length) return; // must be flat to pass
    if (Number(acc.balance) < L.targetBalance) return;
    if (acc.trading_days < L.min_days) return;
    await this.passPhase(st);
  }

  async passPhase(st) {
    const acc = st.acc;
    const size = Number(acc.account_size);
    const phases = acc.rules?.phases || [];
    await q(`UPDATE pending_orders SET status='cancelled', note='Phase passed', updated_at=now() WHERE account_id=$1 AND status='pending'`, [acc.id]);
    st.orders = [];

    if (acc.phase === 'phase1' && phases.length > 1) {
      await q(
        `UPDATE accounts SET phase='phase2', balance=$2, equity=$2, day_start_balance=$2, high_water=$2,
           trading_days=0, last_trade_day=NULL, phase_started_at=now(), updated_at=now() WHERE id=$1`,
        [acc.id, size],
      );
      await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'phase_passed',$2)`, [acc.id, `${phases[0].name || 'Phase 1'} passed — ${phases[1].name || 'Phase 2'} started`]);
      await this.load(acc.id);
      this.emitStatus(this.accounts.get(Number(acc.id)) || st, 'phase_passed');
      return;
    }

    // final evaluation phase passed
    const lastName = phases[phases.length - 1]?.name || 'Evaluation';
    if (acc.program_type === 'pay_after_pass') {
      await q(`UPDATE accounts SET status='awaiting_fee', equity=balance, updated_at=now() WHERE id=$1`, [acc.id]);
      await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'awaiting_fee',$2)`, [acc.id, `${lastName} passed — pay the activation fee to get funded`]);
      acc.status = 'awaiting_fee';
      whoOf(acc).then((n) => alert('passed', `✅ ${n} passed ${acc.program_name} ${sizeOf(acc)} (${acc.login}). Activation fee due.`));
    } else if (this.settings.auto_fund) {
      await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'phase_passed',$2)`, [acc.id, `${lastName} passed`]);
      this.accounts.delete(Number(acc.id));
      await this.fundAccount(acc.id);
      whoOf(acc).then((n) => alert('passed', `✅ ${n} passed ${acc.program_name} ${sizeOf(acc)} (${acc.login}) and was funded automatically.`));
      return;
    } else {
      await q(`UPDATE accounts SET status='review', equity=balance, updated_at=now() WHERE id=$1`, [acc.id]);
      await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'review',$2)`, [acc.id, `${lastName} passed — funded account under review`]);
      acc.status = 'review';
      whoOf(acc).then((n) => alert('passed', `✅ ${n} passed ${acc.program_name} ${sizeOf(acc)} (${acc.login}). Waiting for your review in the dashboard.`));
    }
    this.accounts.delete(Number(acc.id));
    this.emitStatus(st, 'passed');
  }

  // Move an account to the funded stage (admin approval, auto-fund, or after pay-after-pass fee)
  async fundAccount(accountId) {
    const acc = await one('SELECT * FROM accounts WHERE id=$1', [accountId]);
    if (!acc) throw notFound('Account not found');
    const size = Number(acc.account_size);
    await q(
      `UPDATE accounts SET phase='funded', status='active', balance=$2, equity=$2, day_start_balance=$2, high_water=$2,
         trading_days=0, last_trade_day=NULL, funded_at=now(), phase_started_at=now(), fail_reason=NULL, updated_at=now() WHERE id=$1`,
      [accountId, size],
    );
    await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'funded','Funded account is live')`, [accountId]);
    const st = await this.load(accountId);
    if (st) this.emitStatus(st, 'funded');
    return st;
  }

  emitView(id) {
    const cur = this.accounts.get(Number(id));
    if (cur) this.emit('account', cur.acc.user_id, this.view(cur));
  }

  emitStatus(st, kind) {
    this.emit('status', st.acc.user_id, { accountId: st.acc.id, kind, status: st.acc.status });
  }

  // ---------- user actions ----------
  async getOwned(accountId, userId) {
    const st = this.accounts.get(Number(accountId));
    if (!st) {
      const acc = await one('SELECT user_id, status FROM accounts WHERE id=$1', [accountId]);
      if (!acc) throw notFound('Account not found');
      if (userId && acc.user_id !== userId) throw forbidden();
      throw bad(acc.status === 'failed' ? 'This account has failed and can no longer trade' : 'This account is not active for trading');
    }
    if (userId && st.acc.user_id !== userId) throw forbidden();
    return st;
  }

  validateSymbol(symbol) {
    symbol = String(symbol || '').toUpperCase();
    if (!this.settings.symbols.includes(symbol)) throw bad('Symbol not available');
    if (!priceFeed.isFresh(symbol)) throw bad('Market data is temporarily unavailable for this symbol — try again in a moment');
    return symbol;
  }

  validateStops(side, ref, sl, tp) {
    if (sl != null) {
      if (!(sl > 0)) throw bad('Invalid stop loss');
      if (side === 'long' && sl >= ref) throw bad('Stop loss must be below the price for a long');
      if (side === 'short' && sl <= ref) throw bad('Stop loss must be above the price for a short');
    }
    if (tp != null) {
      if (!(tp > 0)) throw bad('Invalid take profit');
      if (side === 'long' && tp <= ref) throw bad('Take profit must be above the price for a long');
      if (side === 'short' && tp >= ref) throw bad('Take profit must be below the price for a short');
    }
  }

  async placeOrder(accountId, userId, body) {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      const L = this.limitsFor(st.acc);
      const symbol = this.validateSymbol(body.symbol);
      const side = body.side === 'short' ? 'short' : body.side === 'long' ? 'long' : null;
      if (!side) throw bad('Side must be long or short');
      const type = body.type === 'limit' ? 'limit' : 'market';
      const notional = Number(body.notional);
      if (!(notional >= Number(this.settings.min_notional || 10))) throw bad(`Minimum order size is ${this.settings.min_notional} USDT`);
      const leverage = Math.floor(Number(body.leverage) || 1);
      if (leverage < 1 || leverage > L.max_leverage) throw bad(`Leverage must be between 1 and ${L.max_leverage}`);
      const sl = body.sl ? Number(body.sl) : null;
      const tp = body.tp ? Number(body.tp) : null;
      const qt = this.quote(symbol);
      const marketPx = side === 'long' ? qt.ask : qt.bid;

      if (type === 'limit') {
        const price = Number(body.price);
        if (!(price > 0)) throw bad('Limit price is required');
        const marketable = side === 'long' ? price >= qt.ask : price <= qt.bid;
        if (!marketable) {
          this.validateStops(side, price, sl, tp);
          if (st.orders.length >= MAX_PENDING_ORDERS) throw bad(`Maximum ${MAX_PENDING_ORDERS} pending orders`);
          const m = this.metrics(st);
          if (notional / leverage > m.freeMargin) throw bad('Insufficient free margin for this order');
          const o = await one(
            `INSERT INTO pending_orders (account_id, symbol, side, notional, price, leverage, sl, tp) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
            [st.acc.id, symbol, side, notional, price, leverage, sl, tp],
          );
          st.orders.push(o);
          this.emit('account', st.acc.user_id, this.view(st));
          return { order: o };
        }
      }
      this.validateStops(side, marketPx, sl, tp);
      const pos = await this.openPosition(st, { symbol, side, notional, leverage, sl, tp }, marketPx);
      this.emit('account', st.acc.user_id, this.view(st));
      return { position: pos };
    });
  }

  async closeByUser(accountId, userId, positionId, reason = 'manual') {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      const p = st.positions.find((x) => x.id === Number(positionId));
      if (!p) throw notFound('Position not found or already closed');
      const qt = this.quote(p.symbol);
      if (!qt) throw bad('No price available right now');
      const px = p.side === 'long' ? qt.bid : qt.ask;
      const res = await this.closePosition(st, p, px, reason);
      await this.checkTarget(st);
      this.emitView(accountId);
      return { closed: p.id, price: px, ...res };
    });
  }

  async closeAll(accountId, userId, reason = 'manual') {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      let n = 0;
      for (const p of [...st.positions]) {
        const qt = this.quote(p.symbol);
        if (!qt) continue;
        await this.closePosition(st, p, p.side === 'long' ? qt.bid : qt.ask, reason);
        n++;
      }
      await this.checkTarget(st);
      this.emitView(accountId);
      return { closed: n };
    });
  }

  async modifyPosition(accountId, userId, positionId, { sl, tp }) {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      const p = st.positions.find((x) => x.id === Number(positionId));
      if (!p) throw notFound('Position not found');
      const nsl = sl === '' || sl == null ? null : Number(sl);
      const ntp = tp === '' || tp == null ? null : Number(tp);
      this.validateStops(p.side, this.markPrice(p), nsl, ntp);
      await q('UPDATE positions SET sl=$2, tp=$3 WHERE id=$1', [p.id, nsl, ntp]);
      p.sl = nsl;
      p.tp = ntp;
      this.emit('account', st.acc.user_id, this.view(st));
      return { position: p };
    });
  }

  async cancelOrder(accountId, userId, orderId) {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      const o = st.orders.find((x) => x.id === Number(orderId));
      if (!o) throw notFound('Order not found');
      await q(`UPDATE pending_orders SET status='cancelled', note='Cancelled by trader', updated_at=now() WHERE id=$1`, [o.id]);
      st.orders = st.orders.filter((x) => x.id !== o.id);
      this.emit('account', st.acc.user_id, this.view(st));
      return { cancelled: o.id };
    });
  }

  // ---------- payouts ----------
  async requestPayout(accountId, userId, { wallet_address, network }) {
    return this.withLock(Number(accountId), async () => {
      const st = await this.getOwned(accountId, userId);
      const acc = st.acc;
      const s = this.settings;
      if (acc.phase !== 'funded') throw bad('Payouts are only available on funded accounts');
      if (s.require_kyc_for_payouts) {
        const who = await one('SELECT kyc_status FROM users WHERE id=$1', [acc.user_id]);
        if (who?.kyc_status !== 'approved') throw bad(who?.kyc_status === 'pending' ? 'Your ID check is being reviewed. You can request payouts once it’s approved.' : 'Verify your identity first: go to Profile, then Identity check. Payouts unlock once it’s approved.');
      }
      if (st.positions.length) throw bad('Close all open positions before requesting a payout');
      if (!wallet_address || String(wallet_address).length < 20) throw bad('Enter a valid wallet address');
      if (!s.payout_networks.includes(network)) throw bad('Choose a supported payout network');
      const pending = await one(`SELECT id FROM payouts WHERE account_id=$1 AND status IN ('requested','approved')`, [acc.id]);
      if (pending) throw bad('You already have a payout in progress for this account');

      const since = acc.last_payout_at || acc.funded_at;
      const waitDays = acc.last_payout_at ? Number(s.payout_interval_days) : Number(s.first_payout_after_days);
      const eligibleAt = new Date(new Date(since).getTime() + waitDays * 86400000);
      if (eligibleAt > new Date()) throw bad(`Next payout available from ${eligibleAt.toISOString().slice(0, 10)}`);

      const size = Number(acc.account_size);
      const profit = Number(acc.balance) - size;
      if (profit <= 0) throw bad('No profit available to withdraw');
      const split = this.rulesFor(acc).profit_split;
      const amount = Math.floor(((profit * split) / 100) * 100) / 100;
      if (amount < Number(s.min_payout)) throw bad(`Minimum payout is $${s.min_payout}`);

      const payout = await tx(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO payouts (user_id, account_id, gross_profit, split_pct, amount, wallet_address, network) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [acc.user_id, acc.id, profit, split, amount, String(wallet_address).trim(), network],
        );
        await c.query(
          `UPDATE accounts SET balance=$2, equity=$2, day_start_balance=$2, high_water=$2, last_payout_at=now(), updated_at=now() WHERE id=$1`,
          [acc.id, size],
        );
        await c.query(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'payout',$2)`, [acc.id, `Payout of $${amount.toFixed(2)} requested`]);
        await c.query(`UPDATE users SET payout_wallet=$2, payout_network=$3 WHERE id=$1`, [acc.user_id, String(wallet_address).trim(), network]);
        return rows[0];
      });
      acc.balance = size; acc.equity = size; acc.day_start_balance = size; acc.high_water = size; acc.last_payout_at = new Date();
      whoOf(acc).then((n) => alert('payout_requested', `🏦 Payout request: ${n} asked for $${amount.toFixed(2)} from ${acc.login} (${network}).`));
      this.emit('account', acc.user_id, this.view(st));
      return payout;
    });
  }

  // Admin rejected a payout: give the profit back to the account
  async restoreProfit(accountId, amount) {
    return this.withLock(Number(accountId), async () => {
      // the payout window goes back to the last payout that wasn't rejected
      const prev = await one(`SELECT max(created_at) AS at FROM payouts WHERE account_id=$1 AND status <> 'rejected'`, [accountId]);
      const lastAt = prev?.at || null;
      const st = this.accounts.get(Number(accountId));
      if (st) {
        st.acc.balance = Number(st.acc.balance) + amount;
        st.acc.day_start_balance = Number(st.acc.day_start_balance) + amount;
        st.acc.high_water = Math.max(Number(st.acc.high_water), Number(st.acc.balance));
        st.acc.last_payout_at = lastAt;
      }
      await q(
        `UPDATE accounts SET balance=balance+$2, equity=equity+$2, day_start_balance=day_start_balance+$2, high_water=GREATEST(high_water, balance+$2), last_payout_at=$3, updated_at=now() WHERE id=$1`,
        [accountId, amount, lastAt],
      );
      this.emitView(accountId);
    });
  }

  // ---------- admin ----------
  async adminFail(accountId, reason) {
    return this.withLock(Number(accountId), async () => {
      const st = this.accounts.get(Number(accountId));
      if (st) return this.failAccount(st, reason || 'Closed by admin');
      await q(`UPDATE accounts SET status='failed', fail_reason=$2, failed_at=now(), updated_at=now() WHERE id=$1`, [accountId, reason || 'Closed by admin']);
      await q(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'failed',$2)`, [accountId, reason || 'Closed by admin']);
    });
  }

  // ---------- periodic jobs ----------
  async flushEquity() {
    const ids = [];
    const eqs = [];
    for (const [id, st] of this.accounts) {
      if (!st.positions.length) continue;
      ids.push(id);
      eqs.push(this.metrics(st).equity);
    }
    if (!ids.length) return;
    await q(
      `UPDATE accounts a SET equity = v.eq, updated_at = now() FROM (SELECT unnest($1::bigint[]) AS id, unnest($2::numeric[]) AS eq) v WHERE a.id = v.id`,
      [ids, eqs],
    );
  }

  async checkDayRollover() {
    const today = utcDay(new Date(), this.settings.day_reset_utc_hour);
    if (today === this.currentDay) return;
    this.currentDay = today;
    console.log(`[engine] new trading day ${today}: resetting daily loss references`);
    for (const [id] of this.accounts) {
      await this.withLock(id, async () => {
        const st = this.accounts.get(id);
        if (!st) return;
        st.acc.day_start_balance = Number(st.acc.balance);
        await q('UPDATE accounts SET day_start_balance=balance WHERE id=$1', [id]);
      });
    }
    // active accounts that are not loaded in memory (shouldn't happen) — keep DB consistent
    await q(`UPDATE accounts SET day_start_balance=balance WHERE status='active' AND NOT (id = ANY($1::bigint[]))`, [[...this.accounts.keys()]]);
  }
}

export const engine = new Engine();
