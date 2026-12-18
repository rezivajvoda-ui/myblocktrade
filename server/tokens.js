// One-time password links. Only a hash of each token is stored; a new link cancels the user's older ones.
import crypto from 'node:crypto';
import { one, q } from './db.js';

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export async function createUserToken(userId, purpose, hours, createdBy) {
  const token = crypto.randomBytes(32).toString('base64url');
  await q('UPDATE user_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
  await q(
    `INSERT INTO user_tokens (user_id, purpose, token_hash, expires_at, created_by) VALUES ($1,$2,$3, now() + make_interval(hours => $4::int), $5)`,
    [userId, purpose, sha(token), hours, createdBy || null],
  );
  return token;
}

export async function findUserToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  return one(
    `SELECT t.*, u.email, u.name, u.role FROM user_tokens t JOIN users u ON u.id=t.user_id
     WHERE t.token_hash=$1 AND t.used_at IS NULL AND t.expires_at > now()`,
    [sha(token)],
  );
}

// mark used first, so the same link can't be used twice at the same moment
export async function useUserToken(id) {
  return one('UPDATE user_tokens SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id', [id]);
}

export function linkFor(req, token) {
  const base = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  return `${base}/set-password?token=${token}`;
}
