import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { one } from './db.js';
import { HttpError } from './util.js';

const COOKIE = 'mbt_session';
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] JWT_SECRET is not set — using a random secret (everyone is logged out on restart). Set JWT_SECRET in production.');
}

export function setSession(res, user) {
  const token = jwt.sign({ uid: user.id }, SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 3600 * 1000,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

export function userIdFromToken(token) {
  try {
    return jwt.verify(token, SECRET).uid;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export const sessionCookieName = COOKIE;

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, email: u.email, name: u.name, country: u.country, role: u.role,
    referral_code: u.referral_code, payout_wallet: u.payout_wallet, payout_network: u.payout_network, created_at: u.created_at,
  };
}

export async function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  const uid = token ? userIdFromToken(token) : null;
  if (uid) {
    const u = await one('SELECT * FROM users WHERE id=$1', [uid]);
    if (u && u.status === 'active') req.user = u;
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please log in'));
  next();
}

export const STAFF = ['admin', 'manager'];
export function requireStaff(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please log in'));
  if (!STAFF.includes(req.user.role)) return next(new HttpError(403, 'Team members only'));
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please log in'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'Admins only'));
  next();
}
