// Live crypto price feed.
// PRICE_FEED=binance (default): public Binance market-data streams (no API key needed).
// PRICE_FEED=sim: simulated random-walk prices for local development only.
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

const WS_URLS = (process.env.BINANCE_WS_URLS || 'wss://data-stream.binance.vision/stream,wss://stream.binance.com:9443/stream')
  .split(',').map((s) => s.trim()).filter(Boolean);
const REST_URLS = (process.env.BINANCE_REST_URLS || 'https://data-api.binance.vision,https://api.binance.com')
  .split(',').map((s) => s.trim()).filter(Boolean);

const INTERVAL_SEC = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

// rough seed prices for simulation mode only
const SIM_SEED = {
  BTCUSDT: 97000, ETHUSDT: 3600, SOLUSDT: 210, BNBUSDT: 690, XRPUSDT: 2.3, DOGEUSDT: 0.38, ADAUSDT: 1.0,
  AVAXUSDT: 45, LINKUSDT: 24, DOTUSDT: 8.5, TRXUSDT: 0.26, LTCUSDT: 110, BCHUSDT: 480, NEARUSDT: 6.4,
  APTUSDT: 11, ARBUSDT: 0.95, OPUSDT: 2.2, SUIUSDT: 4.1, UNIUSDT: 15, ATOMUSDT: 8.1, FILUSDT: 6.2,
  INJUSDT: 28, TONUSDT: 6.1, AAVEUSDT: 340, ETCUSDT: 32, HBARUSDT: 0.31, XLMUSDT: 0.45,
  PEPEUSDT: 0.0000215, SHIBUSDT: 0.0000265, WIFUSDT: 2.9,
};

export class PriceFeed extends EventEmitter {
  constructor() {
    super();
    this.mode = (process.env.PRICE_FEED || 'binance').toLowerCase();
    this.symbols = [];
    this.prices = new Map(); // symbol -> { bid, ask, last, open24, high24, low24, vol24, ts }
    this.ws = null;
    this.wsIndex = 0;
    this.retry = 0;
    this.connected = false;
    this.klineCache = new Map();
    this.simTimer = null;
  }

  setSymbols(symbols) {
    const next = [...new Set(symbols.map((s) => String(s).toUpperCase()))].filter((s) => /^[A-Z0-9]{2,20}$/.test(s));
    const changed = next.join(',') !== this.symbols.join(',');
    this.symbols = next;
    if (changed && this.started) this.restart();
  }

  start() {
    this.started = true;
    if (this.mode === 'sim') this.startSim();
    else this.connect();
  }

  restart() {
    if (this.mode === 'sim') {
      for (const s of this.symbols) if (!this.prices.has(s)) this.seedSim(s);
      return;
    }
    if (this.ws) { try { this.ws.terminate(); } catch {} }
  }

  get(symbol) { return this.prices.get(symbol); }

  isFresh(symbol, maxAgeMs = 15000) {
    const p = this.prices.get(symbol);
    return !!p && Date.now() - p.ts < maxAgeMs;
  }

  snapshot() {
    const out = {};
    for (const s of this.symbols) {
      const p = this.prices.get(s);
      if (p) out[s] = p;
    }
    return out;
  }

  // ---------- Binance ----------
  connect() {
    if (!this.symbols.length) return;
    const streams = this.symbols.flatMap((s) => [`${s.toLowerCase()}@bookTicker`, `${s.toLowerCase()}@miniTicker`]).join('/');
    const base = WS_URLS[this.wsIndex % WS_URLS.length];
    const url = `${base}?streams=${streams}`;
    const ws = new WebSocket(url, { handshakeTimeout: 10000 });
    this.ws = ws;
    let gotData = false;

    ws.on('open', () => {
      this.connected = true;
      console.log(`[prices] connected to ${base} (${this.symbols.length} symbols)`);
    });
    ws.on('message', (buf) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      const d = msg.data;
      if (!d || !d.s) return;
      gotData = true;
      this.retry = 0;
      const p = this.prices.get(d.s) || { bid: 0, ask: 0, last: 0, open24: 0, high24: 0, low24: 0, vol24: 0, ts: 0 };
      if (d.e === '24hrMiniTicker') {
        p.last = +d.c; p.open24 = +d.o; p.high24 = +d.h; p.low24 = +d.l; p.vol24 = +d.q;
        if (!p.bid) { p.bid = p.last; p.ask = p.last; }
      } else if (d.b !== undefined && d.a !== undefined) {
        p.bid = +d.b; p.ask = +d.a;
        if (!p.last) p.last = (p.bid + p.ask) / 2;
      }
      p.ts = Date.now();
      this.prices.set(d.s, p);
    });
    const onDown = (why) => {
      if (this.ws !== ws) return;
      this.connected = false;
      this.ws = null;
      if (!gotData) this.wsIndex++; // try the next endpoint if this one never delivered data
      const delay = Math.min(30000, 1000 * 2 ** this.retry++);
      console.warn(`[prices] stream down (${why}); reconnecting in ${Math.round(delay / 1000)}s`);
      setTimeout(() => this.connect(), delay);
    };
    ws.on('close', () => onDown('closed'));
    ws.on('error', (e) => { onDown(e.message); try { ws.terminate(); } catch {} });
    // Binance closes connections after 24h; recycle every 12h to be safe
    clearTimeout(this.recycleTimer);
    this.recycleTimer = setTimeout(() => { try { ws.close(); } catch {} }, 12 * 3600 * 1000);
  }

  async klines(symbol, interval = '1m', limit = 300) {
    if (!INTERVAL_SEC[interval]) interval = '1m';
    limit = Math.max(10, Math.min(1000, Number(limit) || 300));
    const key = `${symbol}:${interval}:${limit}`;
    const cached = this.klineCache.get(key);
    if (cached && Date.now() - cached.ts < 10000) return cached.data;

    let data;
    if (this.mode === 'sim') data = this.simKlines(symbol, interval, limit);
    else {
      let lastErr;
      for (const base of REST_URLS) {
        try {
          const r = await fetch(`${base}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`, { signal: AbortSignal.timeout(8000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const rows = await r.json();
          data = rows.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
          break;
        } catch (e) { lastErr = e; }
      }
      if (!data) throw new Error(`Chart data unavailable (${lastErr?.message || 'unknown'})`);
    }
    this.klineCache.set(key, { ts: Date.now(), data });
    return data;
  }

  // ---------- Simulation (dev only) ----------
  seedSim(s) {
    const base = SIM_SEED[s] || 1 + Math.random() * 50;
    const spread = base * 0.00005;
    this.prices.set(s, { bid: base - spread, ask: base + spread, last: base, open24: base * (1 + (Math.random() - 0.5) * 0.06), high24: base * 1.03, low24: base * 0.97, vol24: 1e8 * Math.random(), ts: Date.now() });
  }

  startSim() {
    console.log('[prices] SIMULATED price feed (PRICE_FEED=sim) — never use this in production');
    for (const s of this.symbols) this.seedSim(s);
    this.connected = true;
    this.simTimer = setInterval(() => {
      for (const s of this.symbols) {
        const p = this.prices.get(s);
        if (!p) { this.seedSim(s); continue; }
        const vol = s === 'BTCUSDT' ? 0.0004 : 0.0007;
        const last = p.last * (1 + (Math.random() - 0.5) * 2 * vol);
        const spread = last * 0.00005;
        p.last = last; p.bid = last - spread; p.ask = last + spread;
        p.high24 = Math.max(p.high24, last); p.low24 = Math.min(p.low24, last);
        p.ts = Date.now();
      }
    }, 500);
  }

  // test hook: force a price (sim mode only)
  setSimPrice(symbol, price) {
    if (this.mode !== 'sim') return false;
    const p = this.prices.get(symbol);
    if (!p) return false;
    const spread = price * 0.00005;
    Object.assign(p, { last: price, bid: price - spread, ask: price + spread, ts: Date.now() });
    return true;
  }

  simKlines(symbol, interval, limit) {
    const step = INTERVAL_SEC[interval];
    const now = Math.floor(Date.now() / 1000);
    const lastOpen = now - (now % step);
    const p = this.prices.get(symbol);
    let price = p ? p.last : SIM_SEED[symbol] || 10;
    const vol = 0.0015 * Math.sqrt(step / 60);
    const out = [];
    for (let i = 0; i < limit; i++) {
      const close = price;
      const open = close / (1 + (Math.random() - 0.5) * 2 * vol);
      const high = Math.max(open, close) * (1 + Math.random() * vol * 0.6);
      const low = Math.min(open, close) * (1 - Math.random() * vol * 0.6);
      out.push({ time: lastOpen - i * step, open, high, low, close, volume: Math.random() * 1000 });
      price = open;
    }
    return out.reverse();
  }
}

export const priceFeed = new PriceFeed();
