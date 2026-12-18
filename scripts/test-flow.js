// End-to-end API test. Run the server with PRICE_FEED=sim, then: node scripts/test-flow.js
const BASE = process.env.BASE || 'http://localhost:3000';

function client() {
  let cookie = '';
  return async function call(method, path, body) {
    const r = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(`${method} ${path} -> ${r.status} ${data.error}`);
      e.data = data; e.status = r.status;
      throw e;
    }
    return data;
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (cond, msg) => { if (!cond) throw new Error('ASSERT: ' + msg); console.log('  ✓', msg); };
const setPrice = (symbol, price) => fetch(BASE + '/api/dev/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol, price }) });

async function price(call, s) {
  const { tickers } = await call('GET', '/api/public/market/tickers');
  return tickers.find((t) => t.symbol === s);
}

(async () => {
  const stamp = Date.now();
  const admin = client();
  await admin('POST', '/api/auth/login', { email: 'admin@myblocktrade.com', password: 'admin12345' });
  console.log('admin logged in');

  // affiliate + referred trader
  const aff = client();
  const affUser = (await aff('POST', '/api/auth/register', { name: 'Ana Affiliate', email: `aff${stamp}@t.io`, password: 'password1' })).user;
  const t = client();
  const me = (await t('POST', '/api/auth/register', { name: 'Tina Trader', email: `t${stamp}@t.io`, password: 'password1', country: 'Albania', ref: affUser.referral_code })).user;
  ok(me.id, 'trader registered with referral');

  const { programs } = await t('GET', '/api/public/programs');
  ok(programs.length === 4, '4 programs seeded');
  const one = programs.find((p) => p.type === 'one_step');
  const two = programs.find((p) => p.type === 'two_step');
  const paa = programs.find((p) => p.type === 'pay_after_pass');
  const inst = programs.find((p) => p.type === 'instant');

  // coupon
  await admin('POST', '/api/admin/coupons', { code: `TEST${stamp % 10000}`, percent_off: 20 }).catch(() => {});
  const qd = await t('POST', '/api/public/quote', { program_id: one.id, size: 10000, coupon: `TEST${stamp % 10000}` });
  ok(Math.abs(qd.amount - 99 * 0.8) < 0.01, `coupon applied: ${qd.amount}`);

  // ---- 1-step: buy, pass, fund, payout ----
  console.log('\n1-Step flow');
  let co = await t('POST', '/api/me/checkout', { program_id: one.id, size: 10000, coupon: `TEST${stamp % 10000}` });
  ok(co.order.status === 'pending', 'order created (pending)');
  const paid = await t('POST', `/api/me/orders/${co.order.id}/simulate-payment`);
  ok(paid.accountId, 'test payment created account');
  const accId = paid.accountId;
  let d = await t('GET', `/api/me/accounts/${accId}`);
  ok(d.account.phase === 'phase1' && d.live.balance === 10000, 'account in phase1 with $10k');

  const btc = await price(t, 'BTCUSDT');
  // long $50k notional at 10x: margin 5k. Then move price +2.2% -> ~$1100 profit (>10% target of $1000)
  await t('POST', `/api/me/trade/${accId}/order`, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 50000, leverage: 10 });
  d = await t('GET', `/api/me/accounts/${accId}`);
  ok(d.live.positions.length === 1, 'position opened');
  ok(d.live.balance < 10000, `open fee charged (balance ${d.live.balance.toFixed(2)})`);
  // limit order + cancel
  const lim = await t('POST', `/api/me/trade/${accId}/order`, { symbol: 'ETHUSDT', side: 'long', type: 'limit', notional: 1000, leverage: 5, price: 1 });
  ok(lim.order && lim.order.status === 'pending', 'limit order resting');
  await t('DELETE', `/api/me/trade/${accId}/orders/${lim.order.id}`);
  // invalid SL
  await t('PATCH', `/api/me/trade/${accId}/positions/${d.live.positions[0].id}`, { sl: btc.last * 1.5 }).then(() => ok(false, 'bad SL accepted')).catch((e) => ok(e.status === 400, 'invalid stop loss rejected'));
  // over-leverage
  await t('POST', `/api/me/trade/${accId}/order`, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 100, leverage: 500 }).then(() => ok(false, 'lev')).catch((e) => ok(e.status === 400, 'leverage above program max rejected'));

  await setPrice('BTCUSDT', btc.last * 1.025);
  await sleep(300);
  await t('POST', `/api/me/trade/${accId}/close-all`);
  await sleep(300);
  d = await t('GET', `/api/me/accounts/${accId}`);
  ok(d.account.status === 'review', `passed -> under review (balance ${Number(d.account.balance).toFixed(2)})`);

  await admin('POST', `/api/admin/accounts/${accId}/approve`);
  d = await t('GET', `/api/me/accounts/${accId}`);
  ok(d.account.phase === 'funded' && d.account.status === 'active' && d.live.balance === 10000, 'admin approved -> funded $10k');

  // profit on funded, payout should wait for first_payout_after_days
  const btc2 = await price(t, 'BTCUSDT');
  await t('POST', `/api/me/trade/${accId}/order`, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 20000, leverage: 10 });
  await setPrice('BTCUSDT', btc2.last * 1.02);
  await sleep(300);
  await t('POST', `/api/me/trade/${accId}/close-all`);
  // ID check comes first
  const wallet = { account_id: accId, wallet_address: 'TXyz1234567890abcdefghijklmnopqrs', network: 'USDT (TRC20)' };
  await t('POST', '/api/me/payouts', wallet).then(() => ok(false, 'payout without ID')).catch((e) => ok(/Verify your identity/.test(e.message), 'payout blocked until ID is verified'));
  const photo = `data:image/jpeg;base64,${Buffer.from(Array.from({ length: 30000 }, (_, i) => (i * 7919) % 251)).toString('base64')}`;
  await t('POST', '/api/me/kyc', { full_name: 'Test Trader', country: 'Spain', doc_type: 'id_card', front: photo, selfie: photo }).then(() => ok(false, 'id card without back')).catch((e) => ok(/Back of the document/.test(e.message), 'ID card needs the back photo'));
  await t('POST', '/api/me/kyc', { full_name: 'Test Trader', country: 'Spain', doc_type: 'passport', front: 'data:text/html;base64,PGgxPg==', selfie: photo }).then(() => ok(false, 'html upload')).catch((e) => ok(/upload a photo/.test(e.message), 'non-image upload refused'));
  await t('POST', '/api/me/kyc', { full_name: 'Test Trader', country: 'Spain', doc_type: 'passport', front: photo, selfie: photo });
  ok((await t('GET', '/api/me/kyc')).kyc_status === 'pending', 'ID check sent and pending');
  await t('POST', '/api/me/payouts', wallet).then(() => ok(false, 'payout while pending')).catch((e) => ok(/being reviewed/.test(e.message), 'payout blocked while ID is being checked'));
  const meNow = await t('GET', '/api/auth/me');
  const queue = await admin('GET', '/api/admin/kyc');
  ok(queue.checks.some((c) => c.id === meNow.user.id && c.docs.includes('front') && c.docs.includes('selfie')), 'ID check is in the admin queue');
  await admin('POST', `/api/admin/kyc/${meNow.user.id}/approve`);
  ok((await t('GET', '/api/me/kyc')).kyc_status === 'approved', 'admin approved the ID check');
  await t('POST', '/api/me/payouts', wallet).then(() => ok(false, 'early payout')).catch((e) => ok(/Next payout/.test(e.message), 'payout blocked before first payout date'));
  await admin('PUT', '/api/admin/settings', { first_payout_after_days: 0 });
  const pr = await t('POST', '/api/me/payouts', { account_id: accId, wallet_address: 'TXyz1234567890abcdefghijklmnopqrs', network: 'USDT (TRC20)' });
  ok(pr.payout.amount > 0 && Math.abs(pr.payout.amount - pr.payout.gross_profit * 0.8) < 0.02, `payout requested $${pr.payout.amount} (80% of ${Number(pr.payout.gross_profit).toFixed(2)})`);
  d = await t('GET', `/api/me/accounts/${accId}`);
  ok(d.live.balance === 10000, 'balance reset to starting size after payout request');
  await admin('POST', `/api/admin/payouts/${pr.payout.id}/reject`, { note: 'test' });
  d = await t('GET', `/api/me/accounts/${accId}`);
  ok(Math.abs(d.live.balance - (10000 + Number(pr.payout.gross_profit))) < 0.01, 'rejected payout returns profit to account');
  const pr2 = await t('POST', '/api/me/payouts', { account_id: accId, wallet_address: 'TXyz1234567890abcdefghijklmnopqrs', network: 'USDT (TRC20)' });
  await admin('POST', `/api/admin/payouts/${pr2.payout.id}/paid`, { tx_hash: '0xabc' });
  const pays = await t('GET', '/api/me/payouts');
  ok(pays.payouts.some((p) => p.status === 'paid'), 'payout marked paid');
  await admin('PUT', '/api/admin/settings', { first_payout_after_days: 7 });

  // ---- 2-step: phase1 -> phase2, then daily-loss breach ----
  console.log('\n2-Step flow');
  co = await t('POST', '/api/me/checkout', { program_id: two.id, size: 25000 });
  const acc2 = (await t('POST', `/api/me/orders/${co.order.id}/simulate-payment`)).accountId;
  const eth = await price(t, 'ETHUSDT');
  await t('POST', `/api/me/trade/${acc2}/order`, { symbol: 'ETHUSDT', side: 'short', type: 'market', notional: 100000, leverage: 20 });
  await setPrice('ETHUSDT', eth.last * 0.975);
  await sleep(300);
  await t('POST', `/api/me/trade/${acc2}/close-all`);
  d = await t('GET', `/api/me/accounts/${acc2}`);
  ok(d.account.phase === 'phase2' && d.live.balance === 25000, 'phase 1 passed -> phase 2 at $25k');
  const sol = await price(t, 'SOLUSDT');
  await t('POST', `/api/me/trade/${acc2}/order`, { symbol: 'SOLUSDT', side: 'long', type: 'market', notional: 100000, leverage: 20 });
  await setPrice('SOLUSDT', sol.last * 0.98); // -2% on 100k = -2000 > 5% daily of 25k = 1250
  await sleep(1500);
  d = await t('GET', `/api/me/accounts/${acc2}`);
  ok(d.account.status === 'failed' && /Daily loss/.test(d.account.fail_reason), `breach detected: ${d.account.fail_reason}`);
  await t('POST', `/api/me/trade/${acc2}/order`, { symbol: 'BTCUSDT', side: 'long', type: 'market', notional: 100, leverage: 1 }).then(() => ok(false, 'traded failed')).catch((e) => ok(e.status === 400, 'failed account cannot trade'));

  // ---- SL triggers automatically ----
  console.log('\nStop loss + pay-after-pass + instant');
  co = await t('POST', '/api/me/checkout', { program_id: paa.id, size: 25000 });
  const acc3 = (await t('POST', `/api/me/orders/${co.order.id}/simulate-payment`)).accountId;
  const xrp = await price(t, 'XRPUSDT');
  await t('POST', `/api/me/trade/${acc3}/order`, { symbol: 'XRPUSDT', side: 'long', type: 'market', notional: 5000, leverage: 5, sl: xrp.last * 0.99 });
  await setPrice('XRPUSDT', xrp.last * 0.985);
  await sleep(1200);
  d = await t('GET', `/api/me/accounts/${acc3}`);
  ok(d.live.positions.length === 0 && d.trades[0]?.close_reason === 'sl', 'stop loss closed position automatically');
  ok(d.account.trading_days === 1, 'trading day counted');
  // reach target but min_days=3 not met -> stays active
  const doge = await price(t, 'DOGEUSDT');
  await t('POST', `/api/me/trade/${acc3}/order`, { symbol: 'DOGEUSDT', side: 'long', type: 'market', notional: 100000, leverage: 50 });
  await setPrice('DOGEUSDT', doge.last * 1.04);
  await sleep(300);
  await t('POST', `/api/me/trade/${acc3}/close-all`);
  d = await t('GET', `/api/me/accounts/${acc3}`);
  ok(d.account.status === 'active' && d.live.balance > 27500, 'target hit but min trading days not met -> still active');

  // instant: funded immediately, trailing drawdown
  co = await t('POST', '/api/me/checkout', { program_id: inst.id, size: 5000 });
  const acc4 = (await t('POST', `/api/me/orders/${co.order.id}/simulate-payment`)).accountId;
  d = await t('GET', `/api/me/accounts/${acc4}`);
  ok(d.account.phase === 'funded' && d.account.status === 'active', 'instant account funded immediately');

  // affiliate commission
  const affData = await aff('GET', '/api/me/affiliate');
  ok(affData.commissions.length === 4 && affData.total > 0, `affiliate earned $${affData.total.toFixed(2)} on 4 orders`);

  // admin stats + leaderboard
  const st = await admin('GET', '/api/admin/stats');
  ok(st.stats.revenue > 0, `admin revenue $${st.stats.revenue}`);
  const lb = await t('GET', '/api/public/leaderboard');
  ok(Array.isArray(lb.leaders), `leaderboard rows: ${lb.leaders.length}`);
  // non-admin blocked from admin
  await t('GET', '/api/admin/stats').then(() => ok(false, 'admin leak')).catch((e) => ok(e.status === 403, 'traders blocked from admin API'));
  // other user cannot trade my account
  await aff('POST', `/api/me/trade/${acc4}/order`, { symbol: 'BTCUSDT', side: 'long', notional: 100, leverage: 1 }).then(() => ok(false, 'cross-account')).catch((e) => ok(e.status === 403, 'other users cannot trade your account'));

  console.log('\nALL CHECKS PASSED');
  process.exit(0);
})().catch((e) => {
  console.error('\nFAILED:', e.message, e.data || '');
  process.exit(1);
});
