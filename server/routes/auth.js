import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { one, q } from '../db.js';
import { setSession, clearSession, publicUser, requireAuth } from '../auth.js';
import { bad, isEmail, randomCode, HttpError } from '../util.js';
import { findUserToken, useUserToken } from '../tokens.js';

const r = Router();
// behind Cloudflare every request reaches us from a Cloudflare address, so count attempts per real visitor
const visitor = (req) => ipKeyGenerator(String(req.get('cf-connecting-ip') || req.ip || ''));
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: visitor, message: { error: 'Too many attempts — try again in a few minutes' } });

r.post('/register', limiter, async (req, res) => {
  const { name, email, password, country, ref, visitor, source } = req.body || {};
  const em = String(email || '').trim().toLowerCase();
  if (!name || String(name).trim().length < 2) throw bad('Enter your full name');
  if (!isEmail(em)) throw bad('Enter a valid email');
  if (!password || String(password).length < 8) throw bad('Password must be at least 8 characters');
  if (await one('SELECT 1 FROM users WHERE email=$1', [em])) throw bad('An account with this email already exists');
  let referredBy = null;
  if (ref) {
    const aff = await one('SELECT id FROM users WHERE upper(referral_code)=upper($1)', [String(ref).trim()]);
    referredBy = aff?.id || null;
  }
  const hash = await bcrypt.hash(String(password), 10);
  let code = randomCode(8);
  while (await one('SELECT 1 FROM users WHERE referral_code=$1', [code])) code = randomCode(8);
  const user = await one(
    `INSERT INTO users (email, password_hash, name, country, referral_code, referred_by, last_login_at, visitor_id, signup_source) VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8) RETURNING *`,
    [em, hash, String(name).trim().slice(0, 80), country ? String(country).slice(0, 60) : null, code, referredBy,
     /^[A-Za-z0-9_-]{8,40}$/.test(String(visitor || '')) ? String(visitor) : null,
     String(source || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60) || (referredBy ? 'affiliate' : 'direct')],
  );
  await logSignIn(req, user.id);
  setSession(res, user);
  res.json({ user: publicUser(user) });
});

r.post('/login', limiter, async (req, res) => {
  const { email, password } = req.body || {};
  const u = await one('SELECT * FROM users WHERE email=$1', [String(email || '').trim().toLowerCase()]);
  if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash))) throw new HttpError(401, 'Wrong email or password');
  if (u.status !== 'active') throw new HttpError(403, 'This account is suspended — contact support');
  await q('UPDATE users SET last_login_at=now() WHERE id=$1', [u.id]);
  await logSignIn(req, u.id);
  setSession(res, u);
  res.json({ user: publicUser(u) });
});

// one-time password links made by an admin (invites and resets)
async function logSignIn(req, userId) {
  const ip = String(req.get('cf-connecting-ip') || req.ip || '').slice(0, 64);
  await q('INSERT INTO user_logins (user_id, ip, user_agent) VALUES ($1,$2,$3)', [userId, ip, String(req.get('user-agent') || '').slice(0, 300)]).catch(() => {});
}

const LINK_GONE = 'This link has expired or was already used. Ask an admin for a new one.';
r.get('/password-link', limiter, async (req, res) => {
  const t = await findUserToken(String(req.query.token || ''));
  if (!t) throw bad(LINK_GONE);
  res.json({ email: t.email, name: t.name, purpose: t.purpose });
});
r.post('/password-link', limiter, async (req, res) => {
  const { token, password } = req.body || {};
  if (!password || String(password).length < 8) throw bad('Password must be at least 8 characters');
  const t = await findUserToken(String(token || ''));
  if (!t || !(await useUserToken(t.id))) throw bad(LINK_GONE);
  const u = await one('UPDATE users SET password_hash=$2, last_login_at=now() WHERE id=$1 RETURNING *', [t.user_id, await bcrypt.hash(String(password), 10)]);
  if (u.status !== 'active') throw new HttpError(403, 'This account is suspended — contact support');
  await logSignIn(req, u.id);
  setSession(res, u);
  res.json({ user: publicUser(u) });
});

r.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get('/me', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

r.post('/profile', requireAuth, async (req, res) => {
  const { name, country } = req.body || {};
  if (!name || String(name).trim().length < 2) throw bad('Enter your full name');
  const u = await one('UPDATE users SET name=$2, country=$3 WHERE id=$1 RETURNING *', [req.user.id, String(name).trim().slice(0, 80), country ? String(country).slice(0, 60) : null]);
  res.json({ user: publicUser(u) });
});

r.post('/password', requireAuth, limiter, async (req, res) => {
  const { current, password } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) throw bad('Current password is wrong');
  if (!password || String(password).length < 8) throw bad('New password must be at least 8 characters');
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, await bcrypt.hash(String(password), 10)]);
  res.json({ ok: true });
});

export default r;
