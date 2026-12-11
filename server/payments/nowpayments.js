// NOWPayments (crypto payment gateway): hosted invoices + signed IPN callbacks.
// Env: NOWPAYMENTS_API_KEY, NOWPAYMENTS_IPN_SECRET, NOWPAYMENTS_SANDBOX=true (optional)
import crypto from 'node:crypto';

const base = () => (process.env.NOWPAYMENTS_SANDBOX === 'true' ? 'https://api-sandbox.nowpayments.io/v1' : 'https://api.nowpayments.io/v1');

export async function createInvoice({ amount, orderId, description, ipnUrl, successUrl, cancelUrl }) {
  const r = await fetch(`${base()}/invoice`, {
    method: 'POST',
    headers: { 'x-api-key': process.env.NOWPAYMENTS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      price_amount: amount,
      price_currency: 'usd',
      order_id: String(orderId),
      order_description: description,
      ipn_callback_url: ipnUrl,
      success_url: successUrl,
      cancel_url: cancelUrl,
      is_fee_paid_by_user: false,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.invoice_url) {
    console.error('[nowpayments] invoice error', r.status, data);
    const err = new Error(data.message || 'Could not create the crypto invoice — please try again');
    err.status = 502;
    throw err;
  }
  return data; // { id, invoice_url, ... }
}

function sortDeep(obj) {
  if (Array.isArray(obj)) return obj.map(sortDeep);
  if (obj && typeof obj === 'object') {
    return Object.keys(obj).sort().reduce((acc, k) => {
      acc[k] = sortDeep(obj[k]);
      return acc;
    }, {});
  }
  return obj;
}

export function verifyIpn(body, signature) {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha512', secret.trim()).update(JSON.stringify(sortDeep(body))).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// payment_status values: waiting, confirming, confirmed, sending, partially_paid, finished, failed, refunded, expired
export const PAID_STATUSES = new Set(['finished', 'confirmed']);
export const DEAD_STATUSES = new Set(['failed', 'expired', 'refunded']);
