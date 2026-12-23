import { StrictMode, lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource-variable/hanken-grotesk/wght-italic.css';
import './styles.css';
import { AppProvider, useApp } from './lib/store.jsx';
import SiteLayout from './pages/site/SiteLayout.jsx';
import Home from './pages/site/Home.jsx';
import Leaderboard from './pages/site/Leaderboard.jsx';
import FaqPage from './pages/site/Faq.jsx';
import Legal, { Affiliates } from './pages/site/Legal.jsx';
import { Login, Register, SetPassword } from './pages/site/Auth.jsx';
import AppLayout, { RequireUser } from './pages/app/AppLayout.jsx';
import Accounts from './pages/app/Accounts.jsx';
import AccountDetail from './pages/app/AccountDetail.jsx';
import { NewChallenge, OrderPage, Orders } from './pages/app/Purchase.jsx';
import { Payouts, Affiliate, Profile } from './pages/app/Wallet.jsx';
import { Loading, Empty } from './components/ui.jsx';

const Terminal = lazy(() => import('./pages/app/Terminal.jsx'));
const DashLayout = lazy(() => import('./pages/dashboard/DashLayout.jsx'));
const DashOverview = lazy(() => import('./pages/dashboard/Overview.jsx'));
const DashPages = {
  Risk: lazy(() => import('./pages/dashboard/Pages.jsx').then((m) => ({ default: m.RiskPage }))),
  Audit: lazy(() => import('./pages/dashboard/Pages.jsx').then((m) => ({ default: m.AuditPage }))),
  Profile: lazy(() => import('./pages/dashboard/Pages.jsx').then((m) => ({ default: m.UserProfile }))),
  Kyc: lazy(() => import('./pages/dashboard/Pages.jsx').then((m) => ({ default: m.KycPage }))),
  Growth: lazy(() => import('./pages/dashboard/Growth.jsx')),
};
const Admin = {
  Accounts: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminAccounts }))),
  AccountDetail: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminAccountDetail }))),
  Payouts: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminPayouts }))),
  Orders: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminOrders }))),
  Programs: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminPrograms }))),
  Users: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminUsers }))),
  Coupons: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminCoupons }))),
  Commissions: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminCommissions }))),
  Settings: lazy(() => import('./pages/admin/Admin.jsx').then((m) => ({ default: m.AdminSettings }))),
};

// pages only admins can see (and only the owner can change); managers see a short note instead
function AdminOnly({ children }) {
  const { user } = useApp();
  if (user?.role === 'admin') return children;
  return <Empty title="Only admins can open this page">Programs, coupons and settings are visible to admins, and only the owner can change them.</Empty>;
}

// the old admin panel moved to /dashboard: keep old links and bookmarks working
function AdminMoved() {
  const { pathname, search } = useLocation();
  return <Navigate to={`${pathname.replace(/^\/admin/, '/dashboard')}${search}`} replace />;
}

function ScrollTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) { el.scrollIntoView(); return; }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

const S = (el) => <Suspense fallback={<Loading />}>{el}</Suspense>;

function App() {
  return (
    <BrowserRouter>
      <ScrollTop />
      <Routes>
        <Route element={<SiteLayout />}>
          <Route index element={<Home />} />
          <Route path="leaderboard" element={<Leaderboard />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="affiliates" element={<Affiliates />} />
          <Route path="legal/:doc" element={<Legal />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="set-password" element={<SetPassword />} />
        </Route>
        <Route path="app/trade/:id?" element={<RequireUser>{S(<Terminal />)}</RequireUser>} />
        <Route path="app" element={<RequireUser><AppLayout /></RequireUser>}>
          <Route index element={<Accounts />} />
          <Route path="accounts/:id" element={<AccountDetail />} />
          <Route path="new" element={<NewChallenge />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderPage />} />
          <Route path="payouts" element={<Payouts />} />
          <Route path="affiliate" element={<Affiliate />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="dashboard" element={<RequireUser admin>{S(<DashLayout />)}</RequireUser>}>
          <Route index element={S(<DashOverview />)} />
          <Route path="accounts" element={S(<Admin.Accounts />)} />
          <Route path="accounts/:id" element={S(<Admin.AccountDetail />)} />
          <Route path="payouts" element={S(<Admin.Payouts />)} />
          <Route path="orders" element={S(<Admin.Orders />)} />
          <Route path="programs" element={<AdminOnly>{S(<Admin.Programs />)}</AdminOnly>} />
          <Route path="users" element={S(<Admin.Users />)} />
          <Route path="users/:id" element={S(<DashPages.Profile />)} />
          <Route path="risk" element={S(<DashPages.Risk />)} />
          <Route path="activity" element={S(<DashPages.Audit />)} />
          <Route path="coupons" element={<AdminOnly>{S(<Admin.Coupons />)}</AdminOnly>} />
          <Route path="kyc" element={S(<DashPages.Kyc />)} />
          <Route path="growth" element={S(<DashPages.Growth />)} />
          <Route path="affiliates" element={S(<Admin.Commissions />)} />
          <Route path="settings" element={<AdminOnly>{S(<Admin.Settings />)}</AdminOnly>} />
        </Route>
        <Route path="admin/*" element={<AdminMoved />} />
        <Route path="*" element={<SiteLayout />}>
          <Route path="*" element={<div className="wrap" style={{ padding: '80px 0' }}><Empty title="Page not found"><a href="/">Go to the homepage</a></Empty></div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
