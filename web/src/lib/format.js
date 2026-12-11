const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (n, dec = 2) => (n == null || Number.isNaN(Number(n)) ? '—' : (dec === 0 ? usd0 : usd2).format(Number(n)));
export const signedMoney = (n) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${usd2.format(Math.abs(n))}`);
export const pct = (n, d = 2) => (n == null || !Number.isFinite(n) ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}%`);
export const plainPct = (n, d = 1) => `${Number(n).toFixed(d).replace(/\.0+$/, '')}%`;
export const sizeLabel = (n) => (n >= 1000 ? `$${(n / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K` : `$${n}`);

export function priceDecimals(p) {
  p = Math.abs(Number(p));
  if (!p) return 2;
  if (p >= 1000) return 2;
  if (p >= 10) return 3;
  if (p >= 1) return 4;
  if (p >= 0.01) return 5;
  if (p >= 0.0001) return 7;
  return 9;
}
export const price = (p) => (p == null || !Number(p) ? '—' : Number(p).toLocaleString('en-US', { minimumFractionDigits: priceDecimals(p), maximumFractionDigits: priceDecimals(p) }));
export const qty = (q) => {
  q = Number(q);
  if (q >= 1000) return q.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (q >= 1) return q.toLocaleString('en-US', { maximumFractionDigits: 3 });
  return q.toPrecision(4);
};
export const base = (symbol) => String(symbol).replace(/USDT$/, '');
export const pair = (symbol) => `${base(symbol)}/USDT`;

export const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

export const PHASE_LABEL = { phase1: 'Phase 1', phase2: 'Phase 2', funded: 'Funded' };
export const STATUS_LABEL = { active: 'Active', review: 'Under review', awaiting_fee: 'Activation fee due', failed: 'Failed', closed: 'Closed' };
export const TYPE_LABEL = { one_step: '1-Step', two_step: '2-Step', instant: 'Instant', pay_after_pass: 'Pay after pass' };

export function phaseName(acc) {
  if (acc.phase === 'funded') return 'Funded';
  const phases = acc.rules?.phases || [];
  if (phases.length <= 1) return 'Evaluation';
  return acc.phase === 'phase2' ? phases[1]?.name || 'Phase 2' : phases[0]?.name || 'Phase 1';
}

export function statusTone(status) {
  return { active: 'ok', review: 'warn', awaiting_fee: 'warn', failed: 'bad', closed: '' }[status] || '';
}
