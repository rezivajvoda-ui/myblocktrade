import { Link, useParams } from 'react-router-dom';
import { useApp } from '../../lib/store.jsx';
import { plainPct } from '../../lib/format.js';

// Starting templates. Have a lawyer adapt them to your company and jurisdiction before launch.
const DOCS = {
  terms: {
    title: 'Terms of service',
    body: (c) => [
      ['The service', `${c} sells access to simulated trading evaluations ("challenges") and simulated funded accounts. All accounts are demo accounts that use live market prices. No customer funds are traded on any exchange, and challenge fees are not deposits.`],
      ['Eligibility', 'You must be at least 18 years old and legally able to use this service where you live. You may not use the service from a country where it is prohibited.'],
      ['Your account', 'Keep your login details private. One person per account. Sharing accounts, copying another trader, or using tools that exploit price-feed errors or latency is not allowed and can lead to account closure without payout.'],
      ['Challenges and rules', 'Each program has published rules (profit target, daily loss limit, maximum loss, minimum trading days). The rules in force when you bought your challenge apply to that account. Breaking a rule ends the account.'],
      ['Funded accounts and payouts', 'Payouts are performance rewards paid at our discretion under these terms. We may review trading activity before approving a payout and may decline payouts linked to prohibited practices.'],
      ['Changes', 'We may update these terms. Material changes will be announced on the website before they apply.'],
    ],
  },
  privacy: {
    title: 'Privacy policy',
    body: (c) => [
      ['What we collect', 'Your name, email, country, wallet addresses you give us for payouts, your trading activity, payment records from our crypto payment provider, and basic technical logs.'],
      ['Why we collect it', 'To run your accounts, process payments and payouts, prevent fraud, and contact you about your account.'],
      ['Who we share it with', 'Our payment processor, hosting provider, and authorities where the law requires it. We do not sell your data.'],
      ['How long we keep it', 'For as long as your account is open, and afterwards for as long as the law requires for accounting and anti-fraud purposes.'],
      ['Your rights', `You can ask ${c} for a copy of your data, to correct it, or to delete it, by emailing support.`],
    ],
  },
  refunds: {
    title: 'Refund policy',
    body: () => [
      ['Before you trade', 'If you have not placed any trade on a challenge account, you can request a full refund within 14 days of purchase.'],
      ['After you trade', 'Once a trade has been placed, the evaluation has started and the fee is not refundable.'],
      ['Crypto payments', 'Refunds are sent in USDT to a wallet you provide, minus network fees.'],
    ],
  },
  risk: {
    title: 'Risk disclosure',
    body: (c) => [
      ['Simulated trading', `Everything you trade on ${c} is simulated. Results on a demo account may differ from results on a live exchange because of liquidity, slippage and execution differences.`],
      ['Leverage', 'Leverage multiplies gains and losses. Small price moves can quickly reach a loss limit.'],
      ['No advice', 'We do not give investment advice. Nothing on this website is a recommendation to buy or sell any asset.'],
      ['Fees', 'Challenge fees are spent on the evaluation service whether you pass or fail.'],
    ],
  },
};

export default function Legal() {
  const { doc } = useParams();
  const { settings, user } = useApp();
  const d = DOCS[doc] || DOCS.terms;
  const c = settings.company_name || 'My Block Trade';
  return (
    <div className="wrap" style={{ paddingBottom: 90 }}>
      <div className="page-head">
        <h1 className="display h2">{d.title}</h1>
      </div>
      <div className="prose">
        {user?.role === 'admin' && (
          <div className="notice">Admin note: this is a starting template. Have a lawyer adapt it to your company and jurisdiction before launch. Only admins see this message.</div>
        )}
        {d.body(c).map(([h, p]) => (
          <section key={h}>
            <h2>{h}</h2>
            <p>{p}</p>
          </section>
        ))}
        <p className="muted" style={{ marginTop: 40 }}>Questions? Email <a href={`mailto:${settings.support_email}`}>{settings.support_email}</a>. See also: {Object.entries(DOCS).filter(([k]) => k !== doc).map(([k, v], i) => <span key={k}>{i ? ', ' : ''}<Link to={`/legal/${k}`}>{v.title.toLowerCase()}</Link></span>)}.</p>
      </div>
    </div>
  );
}

export function Affiliates() {
  const { settings, user } = useApp();
  return (
    <div className="wrap" style={{ paddingBottom: 90 }}>
      <div className="page-head split" style={{ alignItems: 'end' }}>
        <h1 className="display h2">Earn {plainPct(settings.affiliate_pct ?? 10)} of every challenge you refer</h1>
        <p className="lede" style={{ fontSize: '1.05rem' }}>Share your link with your audience. When someone signs up through it, every challenge they buy earns you a commission.</p>
      </div>
      <ol className="steps" style={{ listStyle: 'none', padding: 0, margin: '10px 0 40px' }}>
        <li className="step"><div className="step-n">1</div><h3 className="h3">Create an account</h3><p>Every account comes with its own referral link.</p></li>
        <li className="step"><div className="step-n">2</div><h3 className="h3">Share your link</h3><p>Post it in your channels, videos or community.</p></li>
        <li className="step"><div className="step-n">3</div><h3 className="h3">Traders sign up</h3><p>They’re linked to you for every purchase they make.</p></li>
        <li className="step"><div className="step-n">4</div><h3 className="h3">Get paid</h3><p>Track commissions in your dashboard and get paid in crypto.</p></li>
      </ol>
      <Link className="btn btn-primary btn-lg" to={user ? '/app/affiliate' : '/register?next=/app/affiliate'}>{user ? 'Get my referral link' : 'Create an account'}</Link>
    </div>
  );
}
