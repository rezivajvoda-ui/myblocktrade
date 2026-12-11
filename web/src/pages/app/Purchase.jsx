import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get, post } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { money, date, dateTime, sizeLabel } from '../../lib/format.js';
import ProgramPicker from '../../components/ProgramPicker.jsx';
import { Badge, Empty, Field, Loading, Modal } from '../../components/ui.jsx';

export function NewChallenge() {
  const { programs, toast, config } = useApp();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [choice, setChoice] = useState(null);
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [couponErr, setCouponErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!choice) return;
    setQuote({ list: Number(choice.program.sizes.find((s) => s.size === choice.size)?.price), discount: 0, amount: Number(choice.program.sizes.find((s) => s.size === choice.size)?.price) });
    setCouponErr('');
  }, [choice]);

  async function applyCoupon() {
    setCouponErr('');
    try {
      const q = await post('/public/quote', { program_id: choice.program.id, size: choice.size, coupon });
      setQuote(q);
    } catch (e) { setCouponErr(e.message); }
  }

  async function pay() {
    setBusy(true);
    try {
      const out = await post('/me/checkout', { program_id: choice.program.id, size: choice.size, coupon: quote?.coupon ? coupon : undefined });
      if (out.redirect.startsWith('http')) window.location.href = out.redirect;
      else nav(out.redirect);
    } catch (e) { toast(e.message, 'bad'); setBusy(false); }
  }

  if (!programs) return <Loading />;
  const row = choice?.program.sizes.find((s) => s.size === choice.size);
  return (
    <>
      <div className="page-title">
        <div>
          <h1>New challenge</h1>
          <p>Choose a program and account size. You pay in crypto at the next step.</p>
        </div>
      </div>
      <div className="site-embed" style={{ background: 'var(--ultra)', borderRadius: 'var(--radius-lg)' }}>
        <ProgramPicker
          programs={programs}
          initialProgram={Number(sp.get('program')) || null}
          initialSize={Number(sp.get('size')) || null}
          onChoose={(program, size) => setChoice({ program, size })}
          ctaLabel="Continue to payment"
        />
      </div>
      {choice && (
        <Modal title="Checkout" onClose={() => setChoice(null)}>
          <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>{choice.program.name}</span><b>{sizeLabel(choice.size)} account</b></div>
          <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Fee</span><b>{money(quote?.list)}</b></div>
          {quote?.discount > 0 && <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Coupon {quote.coupon?.code}</span><b className="up">−{money(quote.discount)}</b></div>}
          {choice.program.type === 'pay_after_pass' && <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Activation fee if you pass</span><b>{money(row?.pass_fee)}</b></div>}
          <div className="ticket-row" style={{ fontSize: '1.05rem', borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 10 }}><span>Total today</span><b>{money(quote?.amount)}</b></div>
          <div className="row" style={{ margin: '16px 0 4px', alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}><Field label="Coupon code"><input className="input" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} /></Field></div>
            <button className="btn btn-ghost" style={{ marginBottom: 14 }} disabled={!coupon} onClick={applyCoupon}>Apply</button>
          </div>
          {couponErr && <p className="error-text">{couponErr}</p>}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={pay}>{busy ? 'Creating payment…' : quote?.amount === 0 ? 'Get my free account' : `Pay ${money(quote?.amount)} with crypto`}</button>
          <p className="hint" style={{ marginTop: 10 }}>
            {config?.paymentsMode === 'test' ? 'Test mode: no payment provider is connected, so you can simulate the payment on the next screen.' : config?.paymentsMode === 'disabled' ? 'Checkout opens soon. Payments are not switched on yet.' : 'You’ll be sent to our crypto payment page. Pay with USDT, BTC, ETH and more.'}
          </p>
        </Modal>
      )}
    </>
  );
}

const ORDER_STATUS = { pending: ['Waiting for payment', 'warn'], paid: ['Paid', 'ok'], expired: ['Expired', 'bad'], failed: ['Failed', 'bad'], cancelled: ['Cancelled', ''] };

export function OrderPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast } = useApp();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => get(`/me/orders/${id}`).then(setData).catch((e) => setData({ error: e.message })), [id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);
  if (!data) return <Loading />;
  if (data.error) return <Empty title="Order not found">{data.error}</Empty>;
  const o = data.order;
  const [label, tone] = ORDER_STATUS[o.status] || [o.status, ''];

  async function simulate() {
    setBusy(true);
    try { await post(`/me/orders/${o.id}/simulate-payment`); toast('Payment simulated', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-title"><div><h1>Order #{o.id}</h1><p>{o.kind === 'pass_fee' ? 'Activation fee' : o.program_name}, {sizeLabel(Number(o.account_size))} account</p></div></div>
      <div className="panel panel-pad" style={{ maxWidth: 620 }}>
        <div className="spread" style={{ marginBottom: 14 }}><Badge tone={tone}>{label}</Badge><span className="muted">{dateTime(o.created_at)}</span></div>
        <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Amount</span><b>{money(o.amount)}</b></div>
        {o.discount > 0 && <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Discount ({o.coupon_code})</span><b>−{money(o.discount)}</b></div>}
        {o.pay_currency && <div className="ticket-row" style={{ fontSize: '.95rem' }}><span>Paid in</span><b>{o.pay_currency}</b></div>}
        {o.status === 'pending' && o.invoice_url && (
          <>
            <p className="muted" style={{ margin: '16px 0' }}>Finish paying on the payment page. This page updates by itself once the payment confirms on the blockchain, which usually takes a few minutes.</p>
            <a className="btn btn-primary" href={o.invoice_url}>Open payment page</a>
          </>
        )}
        {o.status === 'pending' && o.provider === 'test' && (
          <>
            <p className="muted" style={{ margin: '16px 0' }}>Test mode: no payment provider is connected yet. Simulate the payment to create the account.</p>
            <button className="btn btn-primary" disabled={busy} onClick={simulate}>Simulate payment</button>
          </>
        )}
        {o.status === 'paid' && o.account_id && (
          <div style={{ marginTop: 18 }}>
            <p>{o.kind === 'pass_fee' ? 'Activation fee received. Your account is moving to funded.' : 'Payment received. Your account is ready.'}</p>
            <div className="row">
              {o.kind !== 'pass_fee' && <button className="btn btn-primary" onClick={() => nav(`/app/trade/${o.account_id}`)}>Start trading</button>}
              <Link className="btn btn-ghost" to={`/app/accounts/${o.account_id}`}>View account</Link>
            </div>
          </div>
        )}
        {(o.status === 'expired' || o.status === 'failed') && (
          <p style={{ marginTop: 16 }}>This payment didn’t complete. <Link to="/app/new">Start a new checkout</Link> or contact support if you sent funds.</p>
        )}
      </div>
    </>
  );
}

export function Orders() {
  const [orders, setOrders] = useState(null);
  useEffect(() => { get('/me/orders').then((d) => setOrders(d.orders)).catch(() => setOrders([])); }, []);
  if (!orders) return <Loading />;
  return (
    <>
      <div className="page-title"><div><h1>Orders</h1><p>Every challenge and fee you’ve paid for.</p></div></div>
      <div className="panel">
        {orders.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Order</th><th>Date</th><th>Item</th><th className="right">Amount</th><th>Status</th><th /></tr></thead>
              <tbody>{orders.map((o) => {
                const [label, tone] = ORDER_STATUS[o.status] || [o.status, ''];
                return (
                  <tr key={o.id}>
                    <td>#{o.id}</td>
                    <td>{date(o.created_at)}</td>
                    <td>{o.kind === 'pass_fee' ? 'Activation fee' : o.kind === 'grant' ? 'Free account' : o.program_name} {sizeLabel(Number(o.account_size))}</td>
                    <td className="right">{money(o.amount)}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td className="right"><Link className="btn btn-quiet btn-sm" to={`/app/orders/${o.id}`}>Open</Link></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <Empty title="No orders yet"><Link to="/app/new">Buy your first challenge</Link></Empty>}
      </div>
    </>
  );
}
