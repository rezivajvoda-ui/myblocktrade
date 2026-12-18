import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { WebSocketServer } from 'ws';
import { migrate } from './db.js';
import { loadUser, parseCookieHeader, sessionCookieName, userIdFromToken } from './auth.js';
import { engine } from './engine/engine.js';
import { priceFeed } from './engine/prices.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import traderRoutes from './routes/trader.js';
import adminRoutes from './routes/admin.js';
import paymentRoutes from './routes/payments.js';
import { one } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// www.myblocktrade.com -> myblocktrade.com, so every visitor lands on one address (and one login cookie)
const canonical = (() => { try { return process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL) : null; } catch { return null; } })();
app.use((req, res, next) => {
  if (canonical && req.hostname === `www.${canonical.hostname}`) return res.redirect(301, `${canonical.origin}${req.originalUrl}`);
  next();
});
app.use(compression());
app.use('/api/me/kyc', express.json({ limit: '25mb' })); // ID photos
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, prices: priceFeed.connected, mode: priceFeed.mode, accounts: engine.accounts.size }));
app.use('/api/payments', paymentRoutes);
app.use('/api', loadUser);
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/me', traderRoutes);
app.use('/api/admin', adminRoutes);

// Dev-only hook used by the automated flow test to move simulated prices
if (process.env.PRICE_FEED === 'sim' && process.env.NODE_ENV !== 'production') {
  app.post('/api/dev/price', (req, res) => {
    res.json({ ok: priceFeed.setSimPrice(String(req.body.symbol), Number(req.body.price)) });
  });
}

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Frontend (built by Vite into web/dist)
const dist = path.join(__dirname, '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.expose && !err.status ? 'Something went wrong' : err.message });
});

// ---------- websocket: live prices + live account updates ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const socketsByUser = new Map(); // userId -> Set<ws>

wss.on('connection', (ws, req) => {
  const cookies = parseCookieHeader(req.headers.cookie || '');
  ws.userId = cookies[sessionCookieName] ? userIdFromToken(cookies[sessionCookieName]) : null;
  ws.accountSub = null;
  ws.isAlive = true;
  if (ws.userId) {
    if (!socketsByUser.has(ws.userId)) socketsByUser.set(ws.userId, new Set());
    socketsByUser.get(ws.userId).add(ws);
  }
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.t === 'sub' && ws.userId) {
      const acc = await one('SELECT id, user_id FROM accounts WHERE id=$1', [Number(msg.account)]);
      const u = await one('SELECT role FROM users WHERE id=$1', [ws.userId]);
      if (acc && (acc.user_id === ws.userId || u?.role === 'admin' || u?.role === 'manager')) {
        ws.accountSub = acc.id;
        const view = await engine.getView(acc.id);
        if (view) send(ws, { t: 'account', d: view });
      }
    }
  });
  ws.on('close', () => {
    if (ws.userId) socketsByUser.get(ws.userId)?.delete(ws);
  });
  send(ws, { t: 'prices', d: compactPrices() });
});

function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function compactPrices() {
  const out = {};
  for (const [s, p] of Object.entries(priceFeed.snapshot())) {
    const qt = engine.quote(s);
    out[s] = [qt?.bid ?? p.bid, qt?.ask ?? p.ask, p.last, p.open24 ? ((p.last - p.open24) / p.open24) * 100 : 0, p.ts];
  }
  return out;
}

engine.on('account', (userId, view) => {
  const set = socketsByUser.get(userId);
  if (!set) return;
  for (const ws of set) if (ws.accountSub === view.id) send(ws, { t: 'account', d: view });
});
engine.on('status', (userId, d) => {
  const set = socketsByUser.get(userId);
  if (!set) return;
  for (const ws of set) send(ws, { t: 'status', d });
});

setInterval(() => {
  if (!wss.clients.size) return;
  const msg = JSON.stringify({ t: 'prices', d: compactPrices() });
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(msg);
}, 500);

// accounts with no open positions don't get tick updates; refresh subscribed views every 3s
setInterval(async () => {
  for (const ws of wss.clients) {
    if (!ws.accountSub) continue;
    const st = engine.accounts.get(Number(ws.accountSub));
    if (st && !st.positions.length && !st.orders.length) send(ws, { t: 'account', d: engine.view(st) });
  }
}, 3000);

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

// ---------- boot ----------
(async () => {
  await migrate();
  await engine.init();
  server.listen(PORT, () => console.log(`[server] My Block Trade running on :${PORT}`));
})().catch((e) => {
  console.error('Fatal boot error', e);
  process.exit(1);
});
