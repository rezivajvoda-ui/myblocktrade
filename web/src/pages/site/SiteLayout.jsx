import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from '../../components/ui.jsx';
import { useApp } from '../../lib/store.jsx';
import { trackView } from '../../lib/track.js';

export function Disclaimer() {
  const { settings } = useApp();
  return (
    <p className="disclaimer">
      {settings.company_name || 'My Block Trade'} provides simulated trading evaluations and trading education. Every challenge and funded account is a demo
      account that trades on live market prices; no customer money is traded on any exchange. Challenge fees pay for the evaluation service and are not
      deposits. Payouts are performance rewards paid by {settings.company_name || 'My Block Trade'}. Nothing on this website is investment advice. Leveraged
      crypto trading carries a high level of risk.
      {settings.company_address ? ` ${settings.company_address}.` : ''}
    </p>
  );
}

export default function SiteLayout() {
  const { user, settings } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const close = () => setOpen(false);
  const anchor = (hash) => (loc.pathname === '/' ? hash : `/${hash}`);
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const f = () => setAtTop(window.scrollY < 40);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  const overHero = loc.pathname === '/' && atTop && !open;
  useEffect(() => { trackView(loc.pathname); }, [loc.pathname]);

  return (
    <div className="site">
      {settings.announcement && <div className="announce">{settings.announcement}</div>}
      <header className={`nav ${overHero ? 'nav-over' : ''}`}>
        <div className="wrap">
          <Logo />
          <nav className={`nav-links ${open ? 'open' : ''}`} aria-label="Main">
            <a href={anchor('#programs')} onClick={close}>Programs</a>
            <a href={anchor('#how')} onClick={close}>How it works</a>
            <a href={anchor('#rules')} onClick={close}>Rules</a>
            <NavLink to="/leaderboard" onClick={close}>Leaderboard</NavLink>
            <NavLink to="/affiliates" onClick={close}>Affiliates</NavLink>
            <NavLink to="/faq" onClick={close}>FAQ</NavLink>
          </nav>
          <div className="nav-cta">
            {user ? (
              <Link className="btn btn-primary" to="/app">Dashboard</Link>
            ) : (
              <>
                <Link className="btn btn-ghost" to="/login">Log in</Link>
                <Link className="btn btn-primary" to="/register">Start a challenge</Link>
              </>
            )}
            <button className="nav-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>
      </header>
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Outlet />
      </main>
      <footer className="footer">
        <div className="wrap">
          <div className="footer-grid">
            <div>
              <Logo />
              <p style={{ marginTop: 14, maxWidth: 300 }}>Funded crypto trading accounts. Prove your edge on live prices and trade our capital.</p>
              {settings.support_email && <a href={`mailto:${settings.support_email}`}>{settings.support_email}</a>}
            </div>
            <div>
              <h4>Trade</h4>
              <ul>
                <li><a href={anchor('#programs')}>Programs</a></li>
                <li><a href={anchor('#rules')}>Rules</a></li>
                <li><Link to="/leaderboard">Leaderboard</Link></li>
                <li><Link to="/faq">FAQ</Link></li>
              </ul>
            </div>
            <div>
              <h4>Company</h4>
              <ul>
                <li><Link to="/affiliates">Affiliate program</Link></li>
                {settings.telegram_url && <li><a href={settings.telegram_url} target="_blank" rel="noreferrer">Telegram</a></li>}
                {settings.discord_url && <li><a href={settings.discord_url} target="_blank" rel="noreferrer">Discord</a></li>}
                {settings.x_url && <li><a href={settings.x_url} target="_blank" rel="noreferrer">X</a></li>}
              </ul>
            </div>
            <div>
              <h4>Legal</h4>
              <ul>
                <li><Link to="/legal/terms">Terms of service</Link></li>
                <li><Link to="/legal/privacy">Privacy policy</Link></li>
                <li><Link to="/legal/refunds">Refund policy</Link></li>
                <li><Link to="/legal/risk">Risk disclosure</Link></li>
              </ul>
            </div>
          </div>
          <Disclaimer />
          <p className="disclaimer" style={{ border: 0, paddingTop: 0 }}>© {new Date().getFullYear()} {settings.company_name || 'My Block Trade'}</p>
        </div>
      </footer>
    </div>
  );
}
