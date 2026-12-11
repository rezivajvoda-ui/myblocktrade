import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { STATUS_LABEL, statusTone } from '../lib/format.js';

export function Logo({ to = '/', size = 26 }) {
  return (
    <Link to={to} className="logo" aria-label="My Block Trade home">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect x="3" y="19" width="9" height="9" rx="1.2" fill="#EEF0FF" />
        <rect x="11.5" y="11.5" width="9" height="9" rx="1.2" fill="#8D97E6" />
        <rect x="20" y="4" width="9" height="9" rx="1.2" fill="#FFC23D" />
      </svg>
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

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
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
