import { useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutGrid, PlusSquare, CandlestickChart, Wallet, Users, Receipt, UserCog, Gauge, ShieldCheck, Banknote, ShoppingCart, Layers, UserRound, Ticket, Handshake, Settings, Menu, LogOut, Globe } from 'lucide-react';
import { useApp } from '../../lib/store.jsx';
import { useStatusEvents, reconnectSocket } from '../../lib/socket.js';
import { Logo, Loading } from '../../components/ui.jsx';

const STATUS_MESSAGES = {
  failed: ['An account hit a loss limit and has stopped trading.', 'bad'],
  phase_passed: ['Phase passed. Your next phase has started.', 'ok'],
  passed: ['Challenge passed. Check your account for the next step.', 'ok'],
  funded: ['Your funded account is live.', 'ok'],
  created: ['Your new account is ready to trade.', 'ok'],
};

export function RequireUser({ children, admin }) {
  const { user } = useApp();
  const loc = useLocation();
  if (user === undefined) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--ink)' }}><Loading /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/app" replace />;
  return children;
}

export function useStatusToasts() {
  const { toast } = useApp();
  const handler = useCallback((d) => {
    const m = STATUS_MESSAGES[d.kind];
    if (m) toast(m[0], m[1]);
  }, [toast]);
  useStatusEvents(handler);
}

export default function AppLayout() {
  const { user, logout } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useStatusToasts();
  useEffect(() => setOpen(false), [loc.pathname]);
  const isAdmin = user?.role === 'admin';
  const L = ({ to, icon: Icon, children, end }) => (
    <NavLink to={to} end={end} className="navlink"><Icon size={17} aria-hidden="true" />{children}</NavLink>
  );

  return (
    <div className="app">
      <aside className={`side ${open ? 'open' : ''}`} aria-label="Dashboard navigation">
        <Logo to="/app" size={24} />
        <L to="/app" icon={LayoutGrid} end>Accounts</L>
        <L to="/app/trade" icon={CandlestickChart}>Trade</L>
        <L to="/app/new" icon={PlusSquare}>New challenge</L>
        <L to="/app/payouts" icon={Wallet}>Payouts</L>
        <L to="/app/affiliate" icon={Users}>Affiliate</L>
        <L to="/app/orders" icon={Receipt}>Orders</L>
        <L to="/app/profile" icon={UserCog}>Profile</L>
        {isAdmin && (
          <>
            <div className="side-label">Admin</div>
            <L to="/admin" icon={Gauge} end>Overview</L>
            <L to="/admin/accounts" icon={ShieldCheck}>Accounts</L>
            <L to="/admin/payouts" icon={Banknote}>Payouts</L>
            <L to="/admin/orders" icon={ShoppingCart}>Orders</L>
            <L to="/admin/programs" icon={Layers}>Programs</L>
            <L to="/admin/users" icon={UserRound}>Users</L>
            <L to="/admin/coupons" icon={Ticket}>Coupons</L>
            <L to="/admin/affiliates" icon={Handshake}>Affiliates</L>
            <L to="/admin/settings" icon={Settings}>Settings</L>
          </>
        )}
        <div className="side-foot">
          <div className="who">{user?.name}</div>
          <div className="faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.email}</div>
          <div className="row" style={{ marginTop: 10, gap: 4 }}>
            <a className="btn btn-quiet btn-sm" href="/"><Globe size={14} aria-hidden="true" />Website</a>
            <button className="btn btn-quiet btn-sm" onClick={async () => { await logout(); reconnectSocket(); nav('/'); }}><LogOut size={14} aria-hidden="true" />Log out</button>
          </div>
        </div>
      </aside>
      {open && <div className="modal-back" style={{ zIndex: 55, background: 'rgba(5,8,30,.5)' }} onClick={() => setOpen(false)} />}
      <div className="main">
        <div className="topbar">
          <Logo to="/app" size={22} />
          <button className="btn btn-quiet" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={22} /></button>
        </div>
        <div className="content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
