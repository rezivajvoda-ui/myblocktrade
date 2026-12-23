// Shell for the managers' dashboard at /dashboard: its own sidebar, live counts, and the admin tools inside.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Gauge, ShieldCheck, Banknote, ShoppingCart, UserRound, Layers, Ticket, Handshake, Settings, LogOut, Globe, Menu, LayoutGrid, ShieldAlert, History, IdCard, TrendingUp } from 'lucide-react';
import { useApp } from '../../lib/store.jsx';
import { get } from '../../lib/api.js';
import { reconnectSocket } from '../../lib/socket.js';
import { LogoMark } from '../../components/ui.jsx';

const LiveCtx = createContext(null);
export const useLive = () => useContext(LiveCtx);

// one poll for the whole dashboard: feed, live risk numbers and the sidebar badges
function useLivePoll(ms = 10000) {
  const [live, setLive] = useState(null);
  const load = useCallback(() => get('/admin/live').then(setLive).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, ms);
    return () => clearInterval(t);
  }, [load, ms]);
  return [live, load];
}

export default function DashLayout() {
  const { user, logout } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const [live, reload] = useLivePoll();
  useEffect(() => setOpen(false), [loc.pathname]);
  const c = live?.counts || {};
  const isAdmin = user?.role === 'admin';
  const L = ({ to, icon: Icon, children, end, badge }) => (
    <NavLink to={to} end={end} className="dnav">
      <Icon size={17} aria-hidden="true" />
      <span>{children}</span>
      {badge > 0 && <b className="dnav-badge" aria-label={`${badge} waiting`}>{badge}</b>}
    </NavLink>
  );

  return (
    <LiveCtx.Provider value={{ live, reload }}>
      <div className="dash">
        <aside className={`dash-side ${open ? 'open' : ''}`} aria-label="Dashboard navigation">
          <a className="dash-brand" href="/dashboard">
            <LogoMark size={24} />
            <span>My Block Trade<small>{isAdmin ? 'Managers' : 'Manager'}</small></span>
          </a>
          <L to="/dashboard" icon={Gauge} end>Overview</L>
          <L to="/dashboard/growth" icon={TrendingUp}>Growth</L>
          <div className="dash-side-label">Operations</div>
          <L to="/dashboard/accounts" icon={ShieldCheck} badge={(c.review || 0) + (c.awaiting_fee || 0)}>Accounts</L>
          <L to="/dashboard/payouts" icon={Banknote} badge={c.payouts}>Payouts</L>
          <L to="/dashboard/kyc" icon={IdCard} badge={c.kyc}>ID checks</L>
          <L to="/dashboard/orders" icon={ShoppingCart}>Orders</L>
          <L to="/dashboard/users" icon={UserRound}>Users</L>
          <L to="/dashboard/risk" icon={ShieldAlert} badge={c.flags}>Risk flags</L>
          <div className="dash-side-label">Setup</div>
          {isAdmin && <L to="/dashboard/programs" icon={Layers}>Programs</L>}
          {isAdmin && <L to="/dashboard/coupons" icon={Ticket}>Coupons</L>}
          <L to="/dashboard/affiliates" icon={Handshake}>Affiliates</L>
          {isAdmin && <L to="/dashboard/settings" icon={Settings}>Settings</L>}
          <L to="/dashboard/activity" icon={History}>Activity log</L>
          <div className="dash-side-foot">
            <div className="who">{user?.name}</div>
            <div className="faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.email}</div>
            <div className="dash-side-links">
              <a href="/app"><LayoutGrid size={14} aria-hidden="true" />Trader app</a>
              <a href="/"><Globe size={14} aria-hidden="true" />Website</a>
              <button type="button" onClick={async () => { await logout(); reconnectSocket(); nav('/'); }}><LogOut size={14} aria-hidden="true" />Log out</button>
            </div>
          </div>
        </aside>
        {open && <div className="dash-scrim" onClick={() => setOpen(false)} />}
        <div className="dash-main">
          <div className="dash-topbar">
            <a className="dash-brand" href="/dashboard"><LogoMark size={22} /><span>Managers</span></a>
            <button className="btn btn-quiet" type="button" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={22} /></button>
          </div>
          <div className="dash-content">
            {user && !user.can_edit && <div className="callout" role="note" style={{ marginBottom: 16 }}><div><b>View only.</b> <span className="muted">You can look around, but only the owner can make changes.</span></div></div>}
            <Outlet context={{ live, reload }} />
          </div>
        </div>
      </div>
    </LiveCtx.Provider>
  );
}
