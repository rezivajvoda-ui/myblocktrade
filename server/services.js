// Order + account lifecycle shared by checkout, payment webhooks and the admin panel.
import crypto from 'node:crypto';
import { one, tx, getSettings } from './db.js';
import { engine } from './engine/engine.js';
import { alert } from './notify.js';
import { bad, notFound } from './util.js';
import * as nowpayments from './payments/nowpayments.js';

// nowpayments: real crypto checkout. test: "simulate payment" button (local dev, or ALLOW_TEST_PAYMENTS=true).
// disabled: production without payment keys — checkout is closed so nobody gets free accounts.
export const PAYMENTS_MODE = () => {
  if (process.env.NOWPAYMENTS_API_KEY) return 'nowpayments';
  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_TEST_PAYMENTS === 'true') return 'test';
  return 'disabled';
};

function newLogin() {
  return 'MBT' + String(crypto.randomInt(1000000, 9999999));
}

export function findSize(program, size) {
  const s = (program.sizes || []).find((x) => Number(x.size) === Number(size));
  if (!s) throw bad('That account size is not available for this program');
  return s;
}

export async function validateCoupon(code) {
  if (!code) return null;
  const c = await one(`SELECT * FROM coupons WHERE upper(code)=upper($1) AND active`, [String(code).trim()]);
  if (!c) throw bad('Invalid coupon code');
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw bad('This coupon has expired');
  if (c.max_uses != null && c.uses >= c.max_uses) throw bad('This coupon has been fully used');
  return c;
}

export async function quoteOrder({ programId, size, coupon }) {
  const program = await one('SELECT * FROM programs WHERE id=$1 AND active', [programId]);
  if (!program) throw notFound('Program not found');
  const s = findSize(program, size);
  const c = await validateCoupon(coupon);
  const list = Number(s.price);
  const discount = c ? Math.round(list * Number(c.percent_off)) / 100 : 0;
  return { program, sizeRow: s, coupon: c, list, discount, amount: Math.max(0, Math.round((list - discount) * 100) / 100) };
}

// Create an order and (if a payment provider is configured) a hosted crypto invoice
export async function createCheckout({ user, programId, size, coupon, baseUrl, kind = 'challenge', accountId = null }) {
  let program, list, discount = 0, amount, couponCode = null;
  if (kind === 'pass_fee') {
    const acc = await one('SELECT * FROM accounts WHERE id=$1 AND user_id=$2', [accountId, user.id]);
    if (!acc) throw notFound('Account not found');
    if (acc.status !== 'awaiting_fee') throw bad('This account is not waiting for an activation fee');
    program = await one('SELECT * FROM programs WHERE id=$1', [acc.program_id]);
    const s = (program?.sizes || []).find((x) => Number(x.size) === Number(acc.account_size));
    list = Number(s?.pass_fee || 0);
    if (!(list > 0)) throw bad('No activation fee configured for this account size — contact support');
    amount = list;
    size = acc.account_size;
  } else {
    const qd = await quoteOrder({ programId, size, coupon });
    program = qd.program; list = qd.list; discount = qd.discount; amount = qd.amount; couponCode = qd.coupon?.code || null;
  }

  const mode = PAYMENTS_MODE();
  if (mode === 'disabled' && amount > 0) {
    const err = new Error('Checkout opens soon — payments are not switched on yet.');
    err.status = 503;
    throw err;
  }
  const provider = amount === 0 ? 'free' : mode;
  let order = await one(
    `INSERT INTO orders (user_id, kind, program_id, account_size, list_price, discount, amount, coupon_code, provider, account_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [user.id, kind, program.id, size, list, discount, amount, couponCode, provider, accountId],
  );

  if (provider === 'free') {
    await markOrderPaid(order.id, { provider: 'free' });
    order = await one('SELECT * FROM orders WHERE id=$1', [order.id]);
    return { order, redirect: `/app/orders/${order.id}` };
  }
  if (provider === 'nowpayments') {
    const label = kind === 'pass_fee' ? `Activation fee — ${program.name} $${Number(size).toLocaleString('en-US')}` : `${program.name} — $${Number(size).toLocaleString('en-US')} account`;
    const inv = await nowpayments.createInvoice({
      amount,
      orderId: order.id,
      description: label,
      ipnUrl: `${baseUrl}/api/payments/nowpayments/ipn`,
      successUrl: `${baseUrl}/app/orders/${order.id}`,
      cancelUrl: `${baseUrl}/app/orders/${order.id}`,
    });
    order = await one(`UPDATE orders SET provider_ref=$2, invoice_url=$3 WHERE id=$1 RETURNING *`, [order.id, String(inv.id), inv.invoice_url]);
    return { order, redirect: inv.invoice_url };
  }
  // test mode: no provider configured; the order page shows a "simulate payment" button
  return { order, redirect: `/app/orders/${order.id}` };
}

// Idempotently mark an order paid and deliver what was bought
export async function markOrderPaid(orderId, { provider, payCurrency = null } = {}) {
  const settings = await getSettings();
  const result = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orderId]);
    const order = rows[0];
    if (!order) throw notFound('Order not found');
    if (order.status === 'paid') return { order, accountId: order.account_id, already: true };

    await c.query(`UPDATE orders SET status='paid', paid_at=now(), pay_currency=COALESCE($2, pay_currency), provider=COALESCE($3, provider) WHERE id=$1`, [order.id, payCurrency, provider === 'admin' ? 'admin' : null]);
    if (order.coupon_code) await c.query('UPDATE coupons SET uses = uses + 1 WHERE upper(code)=upper($1)', [order.coupon_code]);

    let accountId = order.account_id;
    let fundAfter = false;
    if (order.kind === 'challenge' || order.kind === 'grant') {
      const { rows: pr } = await c.query('SELECT * FROM programs WHERE id=$1', [order.program_id]);
      const program = pr[0];
      const size = Number(order.account_size);
      const instant = program.type === 'instant' || !(program.rules?.phases || []).length;
      let login = newLogin();
      for (let i = 0; i < 5; i++) {
        const { rows: ex } = await c.query('SELECT 1 FROM accounts WHERE login=$1', [login]);
        if (!ex.length) break;
        login = newLogin();
      }
      const { rows: ar } = await c.query(
        `INSERT INTO accounts (login, user_id, program_id, program_name, program_type, rules, account_size, phase, status,
            balance, equity, day_start_balance, high_water, funded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$9,$9,$9,$10) RETURNING id`,
        [login, order.user_id, program.id, program.name, program.type, JSON.stringify(program.rules), size, instant ? 'funded' : 'phase1', size, instant ? new Date() : null],
      );
      accountId = ar[0].id;
      await c.query('UPDATE orders SET account_id=$2 WHERE id=$1', [order.id, accountId]);
      await c.query(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'created',$2)`, [accountId, order.kind === 'grant' ? 'Account granted by My Block Trade' : `Purchased (order #${order.id})`]);
    } else if (order.kind === 'pass_fee') {
      await c.query(`INSERT INTO account_events (account_id, type, message) VALUES ($1,'fee_paid','Activation fee paid')`, [accountId]);
      if (settings.auto_fund) fundAfter = true;
      else await c.query(`UPDATE accounts SET status='review', updated_at=now() WHERE id=$1 AND status='awaiting_fee'`, [accountId]);
    }

    // affiliate commission
    if (order.kind !== 'grant' && Number(order.amount) > 0) {
      const { rows: ur } = await c.query('SELECT referred_by FROM users WHERE id=$1', [order.user_id]);
      const aff = ur[0]?.referred_by;
      if (aff) {
        const commission = Math.round(Number(order.amount) * Number(settings.affiliate_pct || 0)) / 100;
        if (commission > 0) {
          await c.query(
            `INSERT INTO commissions (affiliate_user_id, order_id, amount) VALUES ($1,$2,$3) ON CONFLICT (order_id) DO NOTHING`,
            [aff, order.id, commission],
          );
        }
      }
    }
    return { order, accountId, fundAfter };
  });

  if (!result.already) {
    const o = result.order;
    one(`SELECT u.name, p.name AS program FROM users u LEFT JOIN programs p ON p.id=$2 WHERE u.id=$1`, [o.user_id, o.program_id]).then((x) => {
      const what = o.kind === 'pass_fee' ? 'activation fee' : `${x?.program || 'challenge'} $${Number(o.account_size).toLocaleString('en-US')}`;
      if (o.kind !== 'grant') alert('order_paid', `💰 Order paid: ${x?.name || 'A trader'} bought ${what} for $${Number(o.amount).toFixed(2)}${payCurrency ? ` (${String(payCurrency).toUpperCase()})` : ''}.`);
    }).catch(() => {});
  }
  if (!result.already && result.accountId) {
    if (result.fundAfter) await engine.fundAccount(result.accountId);
    else {
      const st = await engine.load(result.accountId);
      if (st) engine.emitStatus(st, 'created');
      else engine.emit('status', result.order.user_id, { accountId: result.accountId, kind: 'updated' });
    }
  }
  return result;
}

// Admin: give a free account (giveaways, competitions, compensation)
export async function grantAccount({ userId, programId, size }) {
  const program = await one('SELECT * FROM programs WHERE id=$1', [programId]);
  if (!program) throw notFound('Program not found');
  findSize(program, size);
  const order = await one(
    `INSERT INTO orders (user_id, kind, program_id, account_size, list_price, discount, amount, provider) VALUES ($1,'grant',$2,$3,0,0,0,'admin') RETURNING *`,
    [userId, programId, size],
  );
  return markOrderPaid(order.id, { provider: 'admin' });
}
