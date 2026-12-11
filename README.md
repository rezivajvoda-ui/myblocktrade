# My Block Trade

A crypto-only prop trading firm platform: public website, trader dashboard, browser trading terminal on live Binance prices, automatic rule enforcement, crypto checkout (NOWPayments), payouts, affiliates and an admin panel.

## What's inside

| Part | What it does |
|---|---|
| **Website** (`/`) | Hero, programs & pricing, how it works, rules, payouts, live leaderboard, FAQ, affiliate page, legal pages |
| **Trader dashboard** (`/app`) | Accounts with live rule progress, account detail (objectives, balance curve, daily P/L, stats, trade history), checkout, orders, payouts, affiliate link & commissions, profile |
| **Terminal** (`/app/trade/:id`) | 30 USDT pairs, candlestick chart, market & limit orders, long/short, leverage, stop loss / take profit, positions, orders, history, live equity and loss-limit room |
| **Engine** (`server/engine`) | Fills orders at live bid/ask, charges commission per side, checks equity twice a second, fails accounts on daily/max loss breach, passes phases on target + min days, handles trailing drawdown, resets the trading day at 00:00 UTC |
| **Programs** | 1-Step, 2-Step, Instant Funding, Pay After Pass — all rules, sizes and prices editable in the admin panel |
| **Payments** | NOWPayments hosted crypto invoices + signed IPN webhook. Without keys: test mode locally, checkout closed in production |
| **Admin** (`/admin`) | Overview & revenue, accounts (approve funding, close, notes, give free accounts), payouts (approve / mark paid with tx hash / decline), orders, programs editor, users, coupons, affiliate commissions, settings |

All trading is simulated on live market prices — no exchange account is needed and no customer funds touch an exchange.

## Account lifecycle

```
paid order ─► phase1 ─(target hit, min days met, flat)─► phase2 (2-Step only) ─► review ─(admin approves)─► funded
                 │                                                    │
                 └── equity ≤ daily or max floor ──► failed           └─ Pay After Pass: awaiting_fee ─(fee paid)─► review
Instant Funding: paid order ─► funded
```

* **Daily loss floor** = balance at 00:00 UTC − daily% × starting size
* **Max loss floor** = starting size × (1 − max%); trailing programs use highest balance − max% × size, capped at the starting size
* Turn on **Settings → Fund passed accounts automatically** to skip the manual review.
* A payout request resets the balance to the starting size; declining it gives the profit back.

## Run locally

Requires Node 20+ and Postgres.

```bash
npm install
createdb mbt   # or point DATABASE_URL at any Postgres
PRICE_FEED=sim ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=admin12345 JWT_SECRET=dev npm run dev
```

Open http://localhost:5173 (Vite dev server, proxies the API on :3000). `PRICE_FEED=sim` uses fake prices so you can test offline; drop it to use live Binance prices.

Automated end-to-end API test (needs the server running with `PRICE_FEED=sim` and the admin above):

```bash
npm run test:flow
```

## Deploy on Railway

1. Push this folder to a GitHub repo and create a Railway project from it.
2. Add a **Postgres** database to the project.
3. On the web service, set the variables from `.env.example` — at minimum `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `NODE_ENV=production`, `JWT_SECRET`, `PUBLIC_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
4. **Region: choose EU West (Amsterdam) or Asia** — Binance blocks US IP addresses, and without prices the terminal won't accept orders. `/api/health` shows `"prices": true` when the feed is live.
5. Generate a domain (or add your own) and set `PUBLIC_URL` to it.
6. Run as a **single replica** — the engine keeps live account state in memory.

`railway.json` already sets the build command, start command and health check. Tables and the default programs are created automatically on first boot.

## Switch on crypto payments (NOWPayments)

1. Create a NOWPayments account and complete their verification.
2. In their dashboard create an **API key** and an **IPN secret**.
3. Set the IPN callback URL to `https://YOUR-DOMAIN/api/payments/nowpayments/ipn`.
4. Add `NOWPAYMENTS_API_KEY` and `NOWPAYMENTS_IPN_SECRET` to Railway. Use `NOWPAYMENTS_SANDBOX=true` with sandbox keys first.

Orders become paid when the IPN reports `finished` or `confirmed`; the signature is checked with HMAC-SHA512 and every webhook is stored in `payment_events`.

## Before launch

* Have a lawyer adapt the legal templates in `web/src/pages/site/Legal.jsx` to your company and jurisdiction, and fill in company name/address under **Admin → Settings**.
* Confirm your payment provider accepts prop-firm evaluations.
* Decide your KYC policy for funded traders (the review step before funding is where to do it).
* Replace the placeholder support email and social links in **Admin → Settings**.
* Not built yet: email notifications, self-serve password reset (admins can help users for now), KYC uploads, certificates.

## Project layout

```
server/
  index.js            Express app, websocket (live prices + live account updates), static frontend
  db.js schema.sql    Postgres pool, idempotent schema, seeding, settings cache
  defaults.js         Default programs, symbols and settings
  engine/prices.js    Binance market-data stream + klines (and a simulator for dev)
  engine/engine.js    Trading + rule engine
  services.js         Checkout, order fulfilment, free account grants
  payments/           NOWPayments invoices + IPN verification
  routes/             auth, public, trader (/api/me), admin, payments
web/src/
  pages/site          Public website
  pages/app           Dashboard + terminal
  pages/admin         Admin panel
  components          Charts, program picker, hero rule-envelope chart, UI kit
scripts/test-flow.js  End-to-end API test
```
