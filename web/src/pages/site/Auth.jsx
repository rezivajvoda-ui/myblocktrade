import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { get, post } from '../../lib/api.js';
import { visitorInfo } from '../../lib/track.js';
import { useApp } from '../../lib/store.jsx';
import { reconnectSocket } from '../../lib/socket.js';
import { Field } from '../../components/ui.jsx';

function safeNext(n) {
  return n && n.startsWith('/') && !n.startsWith('//') ? n : '/app';
}

export function Login() {
  const { setUser } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const { user } = await post('/auth/login', form);
      setUser(user);
      reconnectSocket();
      nav(safeNext(sp.get('next')));
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <h1 className="display h2">Log in</h1>
        <p className="muted">Pick up where you left off.</p>
        <form onSubmit={submit}>
          <Field label="Email"><input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          {err && <p className="error-text" role="alert">{err}</p>}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="muted" style={{ marginTop: 20 }}>New here? <Link to={`/register${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next'))}` : ''}`}>Create an account</Link></p>
        <p className="faint" style={{ fontSize: '.85rem' }}>Forgot your password? Email support and we’ll reset it for you.</p>
      </div>
    </div>
  );
}

export function Register() {
  const { setUser } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  let storedRef = '';
  try { storedRef = localStorage.getItem('mbt_ref') || ''; } catch { /* ignore */ }
  const [form, setForm] = useState({ name: '', email: '', password: '', country: '', ref: sp.get('ref') || storedRef });
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!agree) return setErr('Please accept the terms to continue');
    setErr(''); setBusy(true);
    try {
      const { user } = await post('/auth/register', { ...form, ...visitorInfo() });
      setUser(user);
      reconnectSocket();
      nav(safeNext(sp.get('next')));
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <h1 className="display h2">Create your account</h1>
        <p className="muted">It takes a minute. You choose your challenge next.</p>
        <form onSubmit={submit}>
          <Field label="Full name"><input className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Country"><input className="input" autoComplete="country-name" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
          <Field label="Referral code (optional)"><input className="input" value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} /></Field>
          <label className="check" style={{ margin: '6px 0 16px', fontSize: '.9rem' }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span className="muted">I accept the <Link to="/legal/terms" target="_blank">terms</Link> and the <Link to="/legal/risk" target="_blank">risk disclosure</Link>, and I understand all accounts are simulated.</span>
          </label>
          {err && <p className="error-text" role="alert">{err}</p>}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="muted" style={{ marginTop: 20 }}>Already have an account? <Link to={`/login${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next'))}` : ''}`}>Log in</Link></p>
      </div>
    </div>
  );
}

// opened from a one-time link an admin made: invite (choose your password) or password reset
export function SetPassword() {
  const { setUser } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    get(`/auth/password-link?token=${encodeURIComponent(token)}`).then(setInfo).catch((e) => setInfo({ error: e.message }));
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    if (form.password !== form.confirm) { setErr('The two passwords don’t match'); return; }
    setErr(''); setBusy(true);
    try {
      const { user } = await post('/auth/password-link', { token, password: form.password });
      setUser(user);
      reconnectSocket();
      nav(['admin', 'manager'].includes(user.role) ? '/dashboard' : '/app');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const invite = info?.purpose === 'setup';
  return (
    <div className="auth">
      <div className="auth-card">
        {!info ? <p className="muted">Checking your link…</p> : info.error ? (
          <>
            <h1 className="display h2">Link not valid</h1>
            <p className="muted">{info.error}</p>
            <Link className="btn btn-ghost" to="/login">Go to log in</Link>
          </>
        ) : (
          <>
            <h1 className="display h2">{invite ? 'Choose your password' : 'Set a new password'}</h1>
            <p className="muted">{invite ? `Welcome to My Block Trade. Pick a password for ${info.email} to finish setting up your account.` : `Choose a new password for ${info.email}.`}</p>
            <form onSubmit={submit}>
              <input type="email" autoComplete="username" value={info.email} readOnly hidden />
              <Field label="New password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
              <Field label="Repeat the password"><input className="input" type="password" autoComplete="new-password" minLength={8} required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></Field>
              {err && <p className="error-text" role="alert">{err}</p>}
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Saving…' : invite ? 'Save and open my account' : 'Save new password'}</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
