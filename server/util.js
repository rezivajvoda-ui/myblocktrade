import crypto from 'node:crypto';

export function randomCode(len = 8) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const bad = (msg) => new HttpError(400, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const forbidden = (msg = 'Forbidden') => new HttpError(403, msg);

export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export function utcDay(date = new Date(), resetHour = 0) {
  const d = new Date(date.getTime() - resetHour * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function isEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200;
}

// Mask a name for public display: "Anna Kovac" -> "Anna K."
export function maskName(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Trader';
  if (parts.length === 1) return parts[0].slice(0, 12);
  return `${parts[0].slice(0, 12)} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function num(v, name, { min = -Infinity, max = Infinity, optional = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (optional) return null;
    throw bad(`${name} is required`);
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw bad(`${name} must be a number`);
  if (n < min || n > max) throw bad(`${name} must be between ${min} and ${max}`);
  return n;
}
