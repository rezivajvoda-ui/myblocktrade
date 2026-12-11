// One shared websocket for live prices and live account updates
import { useEffect, useState } from 'react';

let ws = null;
let prices = {}; // symbol -> { bid, ask, last, change, ts }
let connected = false;
const priceSubs = new Set();
const accountSubs = new Map(); // accountId -> Set<fn>
const statusSubs = new Set();
const connSubs = new Set();
let wantedAccount = null;
let retry = 0;

function connect() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 0;
    connected = true;
    connSubs.forEach((f) => f(true));
    if (wantedAccount) ws.send(JSON.stringify({ t: 'sub', account: wantedAccount }));
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.t === 'prices') {
      const next = { ...prices };
      for (const [s, a] of Object.entries(msg.d)) next[s] = { bid: a[0], ask: a[1], last: a[2], change: a[3], ts: a[4] };
      prices = next;
      priceSubs.forEach((f) => f(prices));
    } else if (msg.t === 'account') {
      accountSubs.get(msg.d.id)?.forEach((f) => f(msg.d));
    } else if (msg.t === 'status') {
      statusSubs.forEach((f) => f(msg.d));
    }
  };
  ws.onclose = () => {
    connected = false;
    connSubs.forEach((f) => f(false));
    ws = null;
    setTimeout(connect, Math.min(10000, 800 * 2 ** retry++));
  };
}

// call after login/logout so the socket picks up the session cookie
export function reconnectSocket() {
  if (ws) { try { ws.close(); } catch { /* ignore */ } }
  else connect();
}

export function usePrices() {
  const [p, setP] = useState(prices);
  useEffect(() => {
    connect();
    priceSubs.add(setP);
    setP(prices);
    return () => priceSubs.delete(setP);
  }, []);
  return p;
}

export function useConnected() {
  const [c, setC] = useState(connected);
  useEffect(() => {
    connect();
    connSubs.add(setC);
    return () => connSubs.delete(setC);
  }, []);
  return c;
}

export function useLiveAccount(accountId, initial = null) {
  const [view, setView] = useState(initial);
  useEffect(() => {
    if (!accountId) return undefined;
    const id = Number(accountId);
    connect();
    wantedAccount = id;
    if (!accountSubs.has(id)) accountSubs.set(id, new Set());
    accountSubs.get(id).add(setView);
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'sub', account: id }));
    return () => {
      accountSubs.get(id)?.delete(setView);
      if (wantedAccount === id) wantedAccount = null;
    };
  }, [accountId]);
  return [view, setView];
}

export function useStatusEvents(fn) {
  useEffect(() => {
    connect();
    statusSubs.add(fn);
    return () => statusSubs.delete(fn);
  }, [fn]);
}
