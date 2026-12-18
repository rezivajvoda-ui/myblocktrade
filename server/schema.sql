-- My Block Trade database schema (idempotent: safe to run on every boot)

CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  country       TEXT,
  role          TEXT NOT NULL DEFAULT 'trader',          -- trader | admin
  status        TEXT NOT NULL DEFAULT 'active',          -- active | banned
  referral_code TEXT NOT NULL UNIQUE,
  referred_by   BIGINT REFERENCES users(id),
  payout_wallet TEXT,
  payout_network TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS programs (
  id           BIGSERIAL PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL,            -- one_step | two_step | instant | pay_after_pass
  tagline      TEXT,
  description  TEXT,
  active       BOOLEAN NOT NULL DEFAULT true,
  sort_order   INT NOT NULL DEFAULT 0,
  -- rules: { phases:[{name,profit_target,daily_loss,max_loss,min_days}], funded:{daily_loss,max_loss},
  --          drawdown:'static'|'trailing', max_leverage, profit_split }
  rules        JSONB NOT NULL,
  -- sizes: [{ size, price, pass_fee }]
  sizes        JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coupons (
  id          BIGSERIAL PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  percent_off NUMERIC(5,2) NOT NULL,
  max_uses    INT,
  uses        INT NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  kind          TEXT NOT NULL DEFAULT 'challenge',      -- challenge | pass_fee | grant
  program_id    BIGINT REFERENCES programs(id),
  account_size  NUMERIC(14,2) NOT NULL,
  list_price    NUMERIC(14,2) NOT NULL,
  discount      NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount        NUMERIC(14,2) NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'USD',
  coupon_code   TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',        -- pending | paid | expired | failed | cancelled
  provider      TEXT NOT NULL,                          -- nowpayments | test | admin
  provider_ref  TEXT,
  invoice_url   TEXT,
  pay_currency  TEXT,
  account_id    BIGINT,                                 -- account created by (or paid for by) this order
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id);

CREATE TABLE IF NOT EXISTS accounts (
  id                BIGSERIAL PRIMARY KEY,
  login             TEXT NOT NULL UNIQUE,
  user_id           BIGINT NOT NULL REFERENCES users(id),
  program_id        BIGINT REFERENCES programs(id),
  program_name      TEXT NOT NULL,
  program_type      TEXT NOT NULL,
  rules             JSONB NOT NULL,                     -- snapshot of program rules at purchase
  account_size      NUMERIC(14,2) NOT NULL,
  phase             TEXT NOT NULL,                      -- phase1 | phase2 | funded
  status            TEXT NOT NULL DEFAULT 'active',     -- active | review | awaiting_fee | failed | closed
  balance           NUMERIC(16,4) NOT NULL,
  equity            NUMERIC(16,4) NOT NULL,
  day_start_balance NUMERIC(16,4) NOT NULL,
  high_water        NUMERIC(16,4) NOT NULL,
  trading_days      INT NOT NULL DEFAULT 0,
  last_trade_day    DATE,
  phase_started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  funded_at         TIMESTAMPTZ,
  last_payout_at    TIMESTAMPTZ,
  fail_reason       TEXT,
  failed_at         TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON accounts(user_id);
CREATE INDEX IF NOT EXISTS accounts_status_idx ON accounts(status);

CREATE TABLE IF NOT EXISTS account_events (
  id          BIGSERIAL PRIMARY KEY,
  account_id  BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,      -- created | phase_passed | review | funded | failed | payout | admin_note ...
  message     TEXT,
  data        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_events_acc_idx ON account_events(account_id);

CREATE TABLE IF NOT EXISTS positions (
  id           BIGSERIAL PRIMARY KEY,
  account_id   BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  phase        TEXT NOT NULL,
  symbol       TEXT NOT NULL,
  side         TEXT NOT NULL,              -- long | short
  qty          NUMERIC(28,10) NOT NULL,
  entry_price  NUMERIC(24,10) NOT NULL,
  leverage     INT NOT NULL,
  margin       NUMERIC(16,4) NOT NULL,
  sl           NUMERIC(24,10),
  tp           NUMERIC(24,10),
  status       TEXT NOT NULL DEFAULT 'open', -- open | closed
  close_price  NUMERIC(24,10),
  pnl          NUMERIC(16,4),              -- gross price P&L
  fees         NUMERIC(16,4) NOT NULL DEFAULT 0,
  close_reason TEXT,                       -- manual | sl | tp | breach | admin | payout
  opened_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS positions_acc_idx ON positions(account_id, status);

CREATE TABLE IF NOT EXISTS pending_orders (
  id          BIGSERIAL PRIMARY KEY,
  account_id  BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  symbol      TEXT NOT NULL,
  side        TEXT NOT NULL,
  notional    NUMERIC(16,4) NOT NULL,
  price       NUMERIC(24,10) NOT NULL,
  leverage    INT NOT NULL,
  sl          NUMERIC(24,10),
  tp          NUMERIC(24,10),
  status      TEXT NOT NULL DEFAULT 'pending',  -- pending | filled | cancelled
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pending_orders_acc_idx ON pending_orders(account_id, status);

CREATE TABLE IF NOT EXISTS payouts (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  account_id      BIGINT NOT NULL REFERENCES accounts(id),
  gross_profit    NUMERIC(16,4) NOT NULL,
  split_pct       NUMERIC(5,2) NOT NULL,
  amount          NUMERIC(16,4) NOT NULL,              -- trader share
  wallet_address  TEXT NOT NULL,
  network         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'requested',   -- requested | approved | paid | rejected
  tx_hash         TEXT,
  admin_note      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS commissions (
  id                BIGSERIAL PRIMARY KEY,
  affiliate_user_id BIGINT NOT NULL REFERENCES users(id),
  order_id          BIGINT NOT NULL UNIQUE REFERENCES orders(id),
  amount            NUMERIC(14,2) NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',   -- pending | paid
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at           TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_events (
  id          BIGSERIAL PRIMARY KEY,
  provider    TEXT NOT NULL,
  payload     JSONB NOT NULL,
  verified    BOOLEAN NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- one-time links: admin invites (choose your password) and password resets made by an admin
CREATE TABLE IF NOT EXISTS user_tokens (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL,                 -- setup | reset
  token_hash  TEXT NOT NULL UNIQUE,          -- sha256 of the token; the token itself is never stored
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_by  BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_tokens_user_idx ON user_tokens(user_id);

-- every change an admin makes in the dashboard
CREATE TABLE IF NOT EXISTS admin_audit (
  id          BIGSERIAL PRIMARY KEY,
  admin_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  method      TEXT NOT NULL,
  route       TEXT NOT NULL,
  params      JSONB,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_created_idx ON admin_audit(created_at DESC);

-- sign-ins, used to spot one person running several accounts
CREATE TABLE IF NOT EXISTS user_logins (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip          TEXT NOT NULL,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_logins_user_idx ON user_logins(user_id);
CREATE INDEX IF NOT EXISTS user_logins_ip_idx ON user_logins(ip);

-- ID checks (KYC) before payouts
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'none';   -- none | pending | approved | rejected
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_note TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_full_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_country TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_doc_type TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_reviewed_by BIGINT REFERENCES users(id);
CREATE TABLE IF NOT EXISTS kyc_documents (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,          -- front | back | selfie
  mime        TEXT NOT NULL,
  data        BYTEA NOT NULL,
  bytes       INT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);

-- website visits, for the growth funnel (anonymous: a random id kept in the visitor's browser)
CREATE TABLE IF NOT EXISTS page_views (
  id          BIGSERIAL PRIMARY KEY,
  visitor     TEXT NOT NULL,
  path        TEXT NOT NULL,
  source      TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS page_views_created_idx ON page_views(created_at);
CREATE INDEX IF NOT EXISTS page_views_visitor_idx ON page_views(visitor);
ALTER TABLE users ADD COLUMN IF NOT EXISTS visitor_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_source TEXT;
