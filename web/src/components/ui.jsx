import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { STATUS_LABEL, statusTone } from '../lib/format.js';

export function LogoMark({ size = 26 }) {
  // option 01, "block candle": a candle whose body is four blocks
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 3V18M50 82V97" stroke="#7CC9A0" strokeWidth="5.5" strokeLinecap="round" />
      <rect x="23" y="19" width="25" height="30" rx="4.5" fill="#2E8B5C" />
      <rect x="52" y="19" width="25" height="30" rx="4.5" fill="#7CC9A0" />
      <rect x="23" y="51" width="25" height="30" rx="4.5" fill="#1F6B47" />
      <rect x="52" y="51" width="25" height="30" rx="4.5" fill="#2E8B5C" />
    </svg>
  );
}

export function Logo({ to = '/', size = 26 }) {
  return (
    <Link to={to} className="logo" aria-label="My Block Trade home">
      <LogoMark size={size} />
      <span className="logo-word">My Block Trade</span>
    </Link>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

export function StatusBadge({ status }) {
  return <span className={`badge ${statusTone(status)}`}>{STATUS_LABEL[status] || status}</span>;
}

export function Badge({ tone = '', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Bar({ value, tone = '' }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`bar ${tone}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${v}%` }} />
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}

export function Loading() {
  return (
    <div className="empty" style={{ display: 'grid', placeItems: 'center' }}>
      <Spinner />
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h3 className="h3">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, tone }) {
  return (
    <div className="panel stat">
      <div className="label">{label}</div>
      <div className={`value ${tone || ''}`}>{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}
