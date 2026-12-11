import { useApp } from '../../lib/store.jsx';
import { money, plainPct } from '../../lib/format.js';

export function faqItems(settings, programs = []) {
  const maxLev = Math.max(1, ...programs.map((p) => p.rules?.max_leverage || 1));
  const maxSplit = Math.max(0, ...programs.map((p) => p.rules?.profit_split || 0));
  const pairs = (settings.symbols || []).length || 30;
  const networks = (settings.payout_networks || []).join(', ');
  return [
    ['What is My Block Trade?', `A crypto prop trading firm. You trade a simulated account that runs on live market prices. Pass the challenge and you get a funded account, where you keep up to ${maxSplit}% of the profit you make.`],
    ['Am I trading real money?', 'No. Every challenge and funded account is a demo account. Orders fill against live bid and ask prices from Binance, but nothing is sent to an exchange. The payouts you earn on a funded account are real and are sent to your crypto wallet.'],
    ['What can I trade?', `${pairs} crypto pairs quoted in USDT, including BTC, ETH and SOL. You can go long or short with leverage up to 1:${maxLev}, set stop losses and take profits, and use market or limit orders. Markets are open 24/7, including weekends.`],
    ['How does the daily loss limit work?', 'Each trading day starts at 00:00 UTC. Your limit is a percentage of your starting account size, measured down from your balance at the start of the day. If your equity, including open trades, touches that level, the account fails.'],
    ['How does the maximum loss work?', 'Your equity can never fall more than the max-loss percentage below your starting balance. On programs with a trailing max loss, the floor moves up as your balance makes new highs, until it reaches your starting balance, where it stops.'],
    ['Is there a time limit?', 'No. Take as long as you need to reach the target. Some programs ask for a minimum number of trading days; a day counts when you open at least one trade.'],
    ['What do trades cost?', `Each trade pays a ${settings.commission_pct ?? 0.04}% commission on its size when it opens and again when it closes, similar to an exchange taker fee.`],
    ['How do payouts work?', `Once your account is funded, request a payout from your dashboard. Your first payout is available ${settings.first_payout_after_days ?? 7} days after funding, then every ${settings.payout_interval_days ?? 14} days. The minimum is ${money(settings.min_payout ?? 50, 0)}. We pay to ${networks || 'USDT, BTC or ETH'}.`],
    ['How do I pay for a challenge?', 'With crypto. At checkout you can pay in USDT, BTC, ETH and many other coins. Your account is created as soon as the payment confirms on the blockchain.'],
    ['What happens if I fail?', 'Your account stops trading and your history stays in your dashboard. You can start a new challenge whenever you like.'],
    ['Can I have more than one account?', 'Yes. You can run several challenges and funded accounts at the same time and switch between them in the terminal.'],
    ['How does the affiliate program work?', `Share your referral link. When someone signs up with it, you earn ${plainPct(settings.affiliate_pct ?? 10)} of every challenge they buy.`],
  ];
}

export function FaqList({ limit }) {
  const { settings, programs } = useApp();
  const items = faqItems(settings, programs || []);
  return (
    <div className="faq">
      {items.slice(0, limit || items.length).map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}

export default function FaqPage() {
  return (
    <div className="wrap" style={{ paddingBottom: 80 }}>
      <div className="page-head">
        <h1 className="display h2">Questions traders ask</h1>
      </div>
      <div className="prose" style={{ maxWidth: 820 }}>
        <FaqList />
      </div>
    </div>
  );
}
