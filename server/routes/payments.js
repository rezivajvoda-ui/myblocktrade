import { Router } from 'express';
import { one, q } from '../db.js';
import { verifyIpn, PAID_STATUSES, DEAD_STATUSES } from '../payments/nowpayments.js';
import { markOrderPaid } from '../services.js';

const r = Router();

r.post('/nowpayments/ipn', async (req, res) => {
  const body = req.body || {};
  const ok = verifyIpn(body, req.get('x-nowpayments-sig'));
  await q('INSERT INTO payment_events (provider, payload, verified) VALUES ($1,$2,$3)', ['nowpayments', JSON.stringify(body), ok]);
  if (!ok) return res.status(401).json({ error: 'bad signature' });

  const orderId = Number(body.order_id);
  const order = orderId ? await one('SELECT * FROM orders WHERE id=$1', [orderId]) : null;
  if (!order) return res.json({ ok: true, ignored: 'unknown order' });

  const status = String(body.payment_status || '');
  if (PAID_STATUSES.has(status)) {
    const priced = Number(body.price_amount);
    const cur = String(body.price_currency || '').toLowerCase();
    if (cur && cur !== 'usd') return res.json({ ok: true, ignored: 'currency mismatch' });
    if (Number.isFinite(priced) && priced + 0.01 < Number(order.amount)) {
      console.warn(`[ipn] order ${order.id}: paid amount ${priced} below order amount ${order.amount}`);
      return res.json({ ok: true, ignored: 'amount mismatch' });
    }
    await markOrderPaid(order.id, { provider: 'nowpayments', payCurrency: body.pay_currency ? String(body.pay_currency).toUpperCase() : null });
  } else if (DEAD_STATUSES.has(status) && order.status === 'pending') {
    await q(`UPDATE orders SET status=$2 WHERE id=$1 AND status='pending'`, [order.id, status === 'expired' ? 'expired' : 'failed']);
  }
  res.json({ ok: true });
});

export default r;
