import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api.js';
import { useApp } from '../../lib/store.jsx';
import { useConnected, useLiveAccount, usePrices, useStatusEvents } from '../../lib/socket.js';
import { money, signedMoney, pct, price, qty, pair, base, phaseName, dateTime, sizeLabel, priceDecimals } from '../../lib/format.js';
import { CandleChart } from '../../components/Charts.jsx';
import { Logo, Loading, Empty } from '../../components/ui.jsx';
import { useStatusToasts } from './AppLayout.jsx';

const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'];

function useLocal(key, initial) {
  const [v, setV] = useState(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV];
}

function Markets({ symbols, prices, current, onPick }) {
  const [q, setQ] = useState('');
  const list = symbols.filter((s) => s.toLowerCase().includes(q.toLowerCase().replace('/', '')));
  return (
    <div className="term-markets">
      <div className="search" style={{ position: 'relative' }}>
        <Search size={15} style={{ position: 'absolute', left: 20, top: 21, color: 'var(--faint)' }} aria-hidden="true" />
        <input className="input" style={{ paddingLeft: 32 }} placeholder="Search pairs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search pairs" />
      </div>
      <div className="mkt-list">
        {list.map((s) => {
          const p = prices[s];
          return (
            <button key={s} className="mkt" aria-pressed={s === current} onClick={() => onPick(s)}>
              <b>{base(s)}<span className="faint" style={{ fontWeight: 500 }}>/USDT</span></b>
              <span className="p">{p ? price(p.last) : '—'}</span>
              <span />
              <span className={`c ${p && p.change >= 0 ? 'up' : 'down'}`}>{p ? pct(p.change) : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Ticket({ account, live, symbol, quote, maxLev, onPlaced }) {
  const { toast, settings } = useApp();
  const [side, setSide] = useState('long');
  const [type, setType] = useState('market');
  const [notional, setNotional] = useState('');
  const [lev, setLev] = useLocal('mbt_lev', 10);
  const [limitPx, setLimitPx] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [busy, setBusy] = useState(false);
  const leverage = Math.min(maxLev, Math.max(1, Number(lev) || 1));
  useEffect(() => { setLimitPx(''); setSl(''); setTp(''); }, [symbol]);

  const px = type === 'limit' && Number(limitPx) > 0 ? Number(limitPx) : side === 'long' ? quote?.ask : quote?.bid;
  const n = Number(notional) || 0;
  const margin = n / leverage;
  const fee = (n * (settings.commission_pct ?? 0.04)) / 100;
  const free = live ? live.freeMargin : 0;
  const buyingPower = Math.max(0, free * leverage * 0.995);
  const units = px ? n / px : 0;

  function setFraction(f) {
    setNotional(String(Math.floor(buyingPower * f)));
  }
  function stopPreset(kind, distPct) {
    if (!px) return;
    const d = priceDecimals(px);
    const up = (kind === 'tp') === (side === 'long');
    const v = px * (1 + (up ? 1 : -1) * distPct / 100);
    (kind === 'tp' ? setTp : setSl)(v.toFixed(d));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await post(`/me/trade/${account.id}/order`, {
        symbol, side, type, notional: n, leverage,
        price: type === 'limit' ? Number(limitPx) : undefined,
        sl: sl ? Number(sl) : undefined, tp: tp ? Number(tp) : undefined,
      });
      if (out.order) toast(`Limit ${side === 'long' ? 'buy' : 'sell'} placed at ${price(out.order.price)}`, 'ok');
      else toast(`${side === 'long' ? 'Bought' : 'Sold'} ${qty(out.position.qty)} ${base(symbol)} at ${price(out.position.entry_price)}`, 'ok');
      setNotional(''); setSl(''); setTp('');
      onPlaced?.();
    } catch (e2) {
      toast(e2.message, 'bad');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="term-ticket" onSubmit={submit} aria-label="Order ticket">
      <div className="ticket-sides">
        <button type="button" className="side-btn long" aria-pressed={side === 'long'} onClick={() => setSide('long')}>
          Buy / Long<small className="num">{quote ? price(quote.ask) : '—'}</small>
        </button>
        <button type="button" className="side-btn short" aria-pressed={side === 'short'} onClick={() => setSide('short')}>
          Sell / Short<small className="num">{quote ? price(quote.bid) : '—'}</small>
        </button>
      </div>
      <div className="seg" style={{ marginBottom: 14 }} role="group" aria-label="Order type">
        <button type="button" aria-pressed={type === 'market'} onClick={() => setType('market')}>Market</button>
        <button type="button" aria-pressed={type === 'limit'} onClick={() => setType('limit')}>Limit</button>
      </div>
      {type === 'limit' && (
        <label className="field"><span>Limit price</span>
          <input className="input" inputMode="decimal" value={limitPx} onChange={(e) => setLimitPx(e.target.value)} placeholder={quote ? price(side === 'long' ? quote.bid : quote.ask).replace(/,/g, '') : ''} required />
        </label>
      )}
      <label className="field"><span>Size in USDT</span>
        <input className="input" inputMode="decimal" value={notional} onChange={(e) => setNotional(e.target.value)} placeholder={`Min ${settings.min_notional ?? 10}`} required />
        <div className="quick">{[0.1, 0.25, 0.5, 1].map((f) => <button type="button" key={f} onClick={() => setFraction(f)}>{f * 100}%</button>)}</div>
      </label>
      <label className="field">
        <span className="spread"><span>Leverage</span><b style={{ color: 'var(--chalk)' }}>{leverage}x</b></span>
        <input className="lev" type="range" min="1" max={maxLev} value={leverage} onChange={(e) => setLev(Number(e.target.value))} />
        <span className="spread faint" style={{ fontSize: '.75rem' }}><span>1x</span><span>{maxLev}x</span></span>
      </label>
      <div className="grid g2" style={{ gap: 8 }}>
        <label className="field"><span>Stop loss</span><input className="input" inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="Price" />
          <div className="quick">{[0.5, 1, 2].map((d) => <button type="button" key={d} onClick={() => stopPreset('sl', d)}>{d}%</button>)}</div>
        </label>
        <label className="field"><span>Take profit</span><input className="input" inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder="Price" />
          <div className="quick">{[1, 2, 4].map((d) => <button type="button" key={d} onClick={() => stopPreset('tp', d)}>{d}%</button>)}</div>
        </label>
      </div>
      <div style={{ margin: '4px 0 14px' }}>
        <div className="ticket-row"><span>Quantity</span><b>{units ? `${qty(units)} ${base(symbol)}` : '—'}</b></div>
        <div className="ticket-row"><span>Margin</span><b>{money(margin)}</b></div>
        <div className="ticket-row"><span>Fee</span><b>{money(fee)}</b></div>
        <div className="ticket-row"><span>Free margin</span><b>{money(free)}</b></div>
      </div>
      <button className={`btn btn-block btn-lg ${side === 'long' ? 'btn-long' : 'btn-short'}`} disabled={busy || !n || !quote}>
        {busy ? 'Placing…' : `${side === 'long' ? 'Buy' : 'Sell'} ${base(symbol)}${type === 'limit' ? ' limit' : ''}`}
      </button>
      {!quote && <p className="hint" style={{ marginTop: 8 }}>Waiting for live prices…</p>}
    </form>
  );
}

function PositionRow({ p, accountId, onChange }) {
  const { toast } = useApp();
  const [edit, setEdit] = useState(false);
  const [sl, setSl] = useState(p.sl ? String(Number(p.sl)) : '');
  const [tp, setTp] = useState(p.tp ? String(Number(p.tp)) : '');
  const [busy, setBusy] = useState(false);
  const notional = Number(p.qty) * p.mark;
  const roe = (p.pnl / Number(p.margin)) * 100;
  async function close() {
    setBusy(true);
    try { const r = await post(`/me/trade/${accountId}/positions/${p.id}/close`); toast(`Closed ${pair(p.symbol)} at ${price(r.price)}`, 'ok'); onChange?.(); }
    catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    try { await patch(`/me/trade/${accountId}/positions/${p.id}`, { sl, tp }); setEdit(false); toast('Stops updated', 'ok'); }
    catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  return (
    <tr>
      <td><b>{pair(p.symbol)}</b></td>
      <td className={p.side === 'long' ? 'up' : 'down'}>{p.side === 'long' ? 'Long' : 'Short'} {p.leverage}x</td>
      <td className="right">{qty(p.qty)}</td>
      <td className="right">{money(notional)}</td>
      <td className="right">{price(p.entry_price)}</td>
      <td className="right">{price(p.mark)}</td>
      <td className="right">
        {edit ? <input className="input inline-input" value={sl} onChange={(e) => setSl(e.target.value)} aria-label="Stop loss" /> : p.sl ? price(p.sl) : <span className="faint">—</span>}
      </td>
      <td className="right">
        {edit ? <input className="input inline-input" value={tp} onChange={(e) => setTp(e.target.value)} aria-label="Take profit" /> : p.tp ? price(p.tp) : <span className="faint">—</span>}
      </td>
      <td className={`right ${p.pnl >= 0 ? 'up' : 'down'}`}><b>{signedMoney(p.pnl)}</b><div style={{ fontSize: '.75rem' }}>{pct(roe)}</div></td>
      <td className="right nowrap">
        {edit ? (
          <>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={save}>Save</button>{' '}
            <button className="btn btn-quiet btn-sm" onClick={() => setEdit(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn btn-quiet btn-sm" onClick={() => setEdit(true)}>Edit stops</button>{' '}
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={close}>Close</button>
          </>
        )}
      </td>
    </tr>
  );
}

export default function Terminal() {
  const { id } = useParams();
  const nav = useNavigate();
  const { settings, toast } = useApp();
  useStatusToasts();
  const prices = usePrices();
  const connected = useConnected();
  const [accounts, setAccounts] = useState(null);
  const [symbol, setSymbol] = useLocal('mbt_symbol', 'BTCUSDT');
  const [interval, setIntervalV] = useLocal('mbt_interval', '15m');
  const [tab, setTab] = useState('positions');
  const [history, setHistory] = useState([]);
  const [confirmAll, setConfirmAll] = useState(false);

  const loadAccounts = useCallback(() => get('/me/accounts').then((d) => {
    const act = d.accounts.filter((a) => a.status === 'active');
    setAccounts(act);
    if (!id && act.length) nav(`/app/trade/${act[0].id}`, { replace: true });
  }), [id, nav]);
  useEffect(() => { loadAccounts().catch(() => setAccounts([])); }, [loadAccounts]);

  const account = accounts?.find((a) => a.id === Number(id));
  const [live] = useLiveAccount(account ? account.id : null);
  const v = live && account && live.id === account.id ? live : null;

  const loadHistory = useCallback(() => {
    if (!account) return;
    get(`/me/accounts/${account.id}`).then((d) => setHistory(d.trades.slice(0, 100))).catch(() => {});
  }, [account]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  useStatusEvents(useCallback((d) => {
    if (account && Number(d.accountId) === account.id) {
      loadAccounts();
      loadHistory();
    }
  }, [account, loadAccounts, loadHistory]));

  const symbols = settings.symbols || [];
  useEffect(() => { if (symbols.length && !symbols.includes(symbol)) setSymbol(symbols[0]); }, [symbols, symbol, setSymbol]);
  const quote = prices[symbol];
  useEffect(() => {
    if (quote?.last) document.title = `${price(quote.last)} ${pair(symbol)} — My Block Trade`;
  }, [quote?.last, symbol]);
  useEffect(() => () => { document.title = 'My Block Trade — Funded crypto trading accounts'; }, []);

  const positions = useMemo(() => v?.positions || [], [v]);
  const orders = useMemo(() => v?.orders || [], [v]);

  if (!accounts) return <div className="term" style={{ display: 'grid', placeItems: 'center' }}><Loading /></div>;
  if (!accounts.length)
    return (
      <div className="term" style={{ display: 'grid', placeItems: 'center' }}>
        <Empty title="No account to trade yet">
          Your terminal opens once you have an active challenge or funded account.
          <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
            <Link className="btn btn-primary" to="/app/new">Start a challenge</Link>
            <Link className="btn btn-ghost" to="/app">Back to dashboard</Link>
          </div>
        </Empty>
      </div>
    );
  if (!account)
    return (
      <div className="term" style={{ display: 'grid', placeItems: 'center' }}>
        <Empty title="This account isn’t trading">
          It may have passed, failed or be under review.
          <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
            <Link className="btn btn-ghost" to={`/app/accounts/${id}`}>See account</Link>
            <Link className="btn btn-primary" to={`/app/trade/${accounts[0].id}`}>Trade another account</Link>
          </div>
        </Empty>
      </div>
    );

  const L = v?.limits || account.limits;
  const equity = v?.equity ?? Number(account.equity);
  const dailyRoom = equity - L.dailyFloor;
  const maxRoom = equity - L.maxFloor;
  const size = Number(account.account_size);
  const maxLev = L.max_leverage || 1;

  async function cancelOrder(oid) {
    try { await del(`/me/trade/${account.id}/orders/${oid}`); toast('Order cancelled', 'ok'); } catch (e) { toast(e.message, 'bad'); }
  }
  async function closeAll() {
    if (!confirmAll) { setConfirmAll(true); setTimeout(() => setConfirmAll(false), 4000); return; }
    setConfirmAll(false);
    try { const r = await post(`/me/trade/${account.id}/close-all`); toast(`Closed ${r.closed} positions`, 'ok'); loadHistory(); } catch (e) { toast(e.message, 'bad'); }
  }

  return (
    <div className="term">
      <div className="term-top">
        <Link to="/app" className="btn btn-quiet btn-sm" aria-label="Back to dashboard"><ArrowLeft size={16} /></Link>
        <Logo to="/app" size={20} />
        <select className="input" style={{ width: 'auto', padding: '6px 8px', fontSize: '.85rem' }} value={account.id} onChange={(e) => nav(`/app/trade/${e.target.value}`)} aria-label="Account">
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.login} — {sizeLabel(Number(a.account_size))} {phaseName(a)}</option>)}
        </select>
        <div className="term-metric">Balance<b>{money(v?.balance ?? account.balance)}</b></div>
        <div className="term-metric">Equity<b>{money(equity)}</b></div>
        <div className="term-metric">Open P/L<b className={(v?.unrealized ?? 0) >= 0 ? 'up' : 'down'}>{signedMoney(v?.unrealized ?? 0)}</b></div>
        <div className="term-metric">Free margin<b>{money(v?.freeMargin ?? equity)}</b></div>
        <div className="term-metric">Daily loss room<b className={dailyRoom < L.dailyAmt * 0.3 ? 'down' : ''}>{money(dailyRoom)}</b></div>
        <div className="term-metric">Max loss room<b className={maxRoom < L.maxAmt * 0.3 ? 'down' : ''}>{money(maxRoom)}</b></div>
        {L.targetBalance && <div className="term-metric">To target<b>{v && v.balance >= L.targetBalance ? 'Reached' : money(L.targetBalance - (v?.balance ?? size))}</b></div>}
        <div className="term-metric" style={{ marginLeft: 'auto' }}>Prices<b className={connected ? 'up' : 'down'} style={{ fontSize: '.85rem' }}>{connected ? 'Live' : 'Reconnecting…'}</b></div>
      </div>
      <div className="term-body">
        <Markets symbols={symbols} prices={prices} current={symbol} onPick={setSymbol} />
        <div className="term-center">
          <div className="chart-head">
            <span className="sym">{pair(symbol)}</span>
            <span className="px">{quote ? price(quote.last) : '—'}</span>
            {quote && <span className={quote.change >= 0 ? 'up' : 'down'}>{pct(quote.change)} 24h</span>}
            <div className="seg" style={{ marginLeft: 'auto' }} role="group" aria-label="Chart interval">
              {INTERVALS.map((i) => <button key={i} aria-pressed={i === interval} onClick={() => setIntervalV(i)}>{i}</button>)}
            </div>
          </div>
          <CandleChart symbol={symbol} interval={interval} live={quote} positions={positions} orders={orders} />
          <div className="term-bottom">
            <div className="tabs spread" role="tablist" style={{ paddingRight: 10 }}>
              <div className="row" style={{ gap: 2 }}>
                <button className="tab" role="tab" aria-selected={tab === 'positions'} onClick={() => setTab('positions')}>Positions ({positions.length})</button>
                <button className="tab" role="tab" aria-selected={tab === 'orders'} onClick={() => setTab('orders')}>Orders ({orders.length})</button>
                <button className="tab" role="tab" aria-selected={tab === 'history'} onClick={() => { setTab('history'); loadHistory(); }}>History</button>
              </div>
              {tab === 'positions' && positions.length > 1 && <button className="btn btn-danger btn-sm" onClick={closeAll}>{confirmAll ? `Confirm: close ${positions.length} at market` : 'Close all'}</button>}
            </div>
            <div className="table-scroll">
              {tab === 'positions' && (positions.length ? (
                <table className="table">
                  <thead><tr><th>Pair</th><th>Side</th><th className="right">Qty</th><th className="right">Value</th><th className="right">Entry</th><th className="right">Mark</th><th className="right">SL</th><th className="right">TP</th><th className="right">P/L</th><th /></tr></thead>
                  <tbody>{positions.map((p) => <PositionRow key={p.id} p={p} accountId={account.id} onChange={loadHistory} />)}</tbody>
                </table>
              ) : <Empty title="No open positions">Use the ticket on the right to open a trade.</Empty>)}
              {tab === 'orders' && (orders.length ? (
                <table className="table">
                  <thead><tr><th>Pair</th><th>Side</th><th className="right">Size</th><th className="right">Limit</th><th className="right">Leverage</th><th>Placed</th><th /></tr></thead>
                  <tbody>{orders.map((o) => (
                    <tr key={o.id}>
                      <td><b>{pair(o.symbol)}</b></td>
                      <td className={o.side === 'long' ? 'up' : 'down'}>{o.side === 'long' ? 'Buy' : 'Sell'}</td>
                      <td className="right">{money(o.notional)}</td>
                      <td className="right">{price(o.price)}</td>
                      <td className="right">{o.leverage}x</td>
                      <td>{dateTime(o.created_at)}</td>
                      <td className="right"><button className="btn btn-ghost btn-sm" onClick={() => cancelOrder(o.id)}>Cancel</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : <Empty title="No pending orders">Limit orders wait here until the price reaches them.</Empty>)}
              {tab === 'history' && (history.length ? (
                <table className="table">
                  <thead><tr><th>Closed</th><th>Pair</th><th>Side</th><th className="right">Entry</th><th className="right">Exit</th><th className="right">Net P/L</th></tr></thead>
                  <tbody>{history.map((t) => {
                    const net = Number(t.pnl) - Number(t.fees);
                    return (
                      <tr key={t.id}>
                        <td>{dateTime(t.closed_at)}</td>
                        <td><b>{pair(t.symbol)}</b></td>
                        <td className={t.side === 'long' ? 'up' : 'down'}>{t.side === 'long' ? 'Long' : 'Short'}</td>
                        <td className="right">{price(t.entry_price)}</td>
                        <td className="right">{price(t.close_price)}</td>
                        <td className={`right ${net >= 0 ? 'up' : 'down'}`}>{signedMoney(net)}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              ) : <Empty title="No closed trades yet" />)}
            </div>
          </div>
        </div>
        <Ticket account={account} live={v} symbol={symbol} quote={quote} maxLev={maxLev} onPlaced={() => setTab('positions')} />
      </div>
    </div>
  );
}
