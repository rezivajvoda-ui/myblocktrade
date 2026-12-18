// Default challenge programs and platform settings.
// Everything here is only a starting point: programs, prices and settings are editable in the admin panel.

export const DEFAULT_PROGRAMS = [
  {
    slug: 'one-step',
    name: '1-Step Challenge',
    type: 'one_step',
    sort_order: 1,
    tagline: 'One phase. Hit the target, get funded.',
    description: 'A single evaluation phase. Reach the profit target without breaking the loss limits and you move straight to a funded account.',
    rules: {
      phases: [{ name: 'Evaluation', profit_target: 10, daily_loss: 4, max_loss: 6, min_days: 0 }],
      funded: { daily_loss: 4, max_loss: 6 },
      drawdown: 'static',
      max_leverage: 50,
      profit_split: 80,
    },
    sizes: [
      { size: 5000, price: 59 },
      { size: 10000, price: 99 },
      { size: 25000, price: 199 },
      { size: 50000, price: 329 },
      { size: 100000, price: 549 },
      { size: 200000, price: 999 },
    ],
  },
  {
    slug: 'two-step',
    name: '2-Step Challenge',
    type: 'two_step',
    sort_order: 2,
    tagline: 'Two phases, wider limits, lowest fees.',
    description: 'Two evaluation phases with more room to breathe: lower targets and wider drawdown limits in exchange for proving yourself twice.',
    rules: {
      phases: [
        { name: 'Phase 1', profit_target: 8, daily_loss: 5, max_loss: 10, min_days: 0 },
        { name: 'Phase 2', profit_target: 5, daily_loss: 5, max_loss: 10, min_days: 0 },
      ],
      funded: { daily_loss: 5, max_loss: 10 },
      drawdown: 'static',
      max_leverage: 100,
      profit_split: 80,
    },
    sizes: [
      { size: 5000, price: 49 },
      { size: 10000, price: 89 },
      { size: 25000, price: 169 },
      { size: 50000, price: 289 },
      { size: 100000, price: 489 },
      { size: 200000, price: 899 },
    ],
  },
  {
    slug: 'instant',
    name: 'Instant Funding',
    type: 'instant',
    sort_order: 3,
    tagline: 'Skip the evaluation. Trade funded from day one.',
    description: 'No challenge phase. Your account is funded immediately and every profitable trade counts toward your payout.',
    rules: {
      phases: [],
      funded: { daily_loss: 3, max_loss: 6 },
      drawdown: 'trailing',
      max_leverage: 20,
      profit_split: 70,
    },
    sizes: [
      { size: 2500, price: 129 },
      { size: 5000, price: 229 },
      { size: 10000, price: 429 },
      { size: 25000, price: 949 },
    ],
  },
  {
    slug: 'pay-after-pass',
    name: 'Pay After Pass',
    type: 'pay_after_pass',
    sort_order: 4,
    tagline: 'Small entry fee now, the rest only if you pass.',
    description: 'Start with a low entry fee. Pass the evaluation, pay the activation fee, and your funded account goes live.',
    rules: {
      phases: [{ name: 'Evaluation', profit_target: 10, daily_loss: 4, max_loss: 6, min_days: 3 }],
      funded: { daily_loss: 4, max_loss: 6 },
      drawdown: 'trailing',
      max_leverage: 50,
      profit_split: 80,
    },
    sizes: [
      { size: 25000, price: 69, pass_fee: 199 },
      { size: 50000, price: 99, pass_fee: 329 },
      { size: 100000, price: 149, pass_fee: 549 },
    ],
  },
];

export const DEFAULT_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'AVAXUSDT',
  'LINKUSDT', 'DOTUSDT', 'TRXUSDT', 'LTCUSDT', 'BCHUSDT', 'NEARUSDT', 'APTUSDT', 'ARBUSDT',
  'OPUSDT', 'SUIUSDT', 'UNIUSDT', 'ATOMUSDT', 'FILUSDT', 'INJUSDT', 'TONUSDT', 'AAVEUSDT',
  'ETCUSDT', 'HBARUSDT', 'XLMUSDT', 'PEPEUSDT', 'SHIBUSDT', 'WIFUSDT',
];

export const DEFAULT_SETTINGS = {
  brand_name: 'My Block Trade',
  support_email: 'support@myblocktrade.com',
  telegram_url: '',
  x_url: '',
  discord_url: '',
  company_name: 'My Block Trade',
  company_address: '',
  symbols: DEFAULT_SYMBOLS,
  commission_pct: 0.04, // per side, % of notional
  spread_bps: 0, // extra spread added on top of exchange bid/ask, in basis points
  min_notional: 10,
  affiliate_pct: 10, // % of each referred order paid as commission
  payout_interval_days: 14,
  min_payout: 50,
  first_payout_after_days: 7,
  payout_networks: ['USDT (TRC20)', 'USDT (ERC20)', 'USDT (BEP20)', 'USDC (ERC20)', 'BTC', 'ETH'],
  auto_fund: false, // if true, passing the final phase funds the account without admin review
  day_reset_utc_hour: 0,
  announcement: '',
  telegram_chat_ids: '', // team chats that get alerts (comma separated)
  telegram_events: { order_paid: true, passed: true, payout_requested: true, kyc: true, failed: false },
  require_kyc_for_payouts: true, // traders need an approved ID check before their first payout
};
