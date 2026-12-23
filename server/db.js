import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { DEFAULT_PROGRAMS, DEFAULT_SETTINGS } from './defaults.js';
import { randomCode } from './util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// numeric columns come back as strings by default; parse them as JS numbers
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
// DATE columns as plain 'YYYY-MM-DD' strings
pg.types.setTypeParser(1082, (v) => v);

const connectionString = process.env.DATABASE_URL || 'postgres://mbt:mbt@localhost:5432/mbt';
const useSsl = process.env.DATABASE_SSL === 'true';

export const pool = new pg.Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

export const q = (text, params) => pool.query(text, params);
export const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;
export const many = async (text, params) => (await pool.query(text, params)).rows;

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ---------- settings (cached) ----------
let settingsCache = null;
export async function getSettings() {
  if (settingsCache) return settingsCache;
  const rows = await many('SELECT key, value FROM settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  settingsCache = s;
  return s;
}
export async function saveSettings(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    await q(
      'INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [k, JSON.stringify(v)],
    );
  }
  settingsCache = null;
  return getSettings();
}

// ---------- migrations + seed ----------
export async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);

  // seed programs once
  const { count } = await one('SELECT count(*)::int AS count FROM programs');
  if (count === 0) {
    for (const p of DEFAULT_PROGRAMS) {
      await q(
        `INSERT INTO programs (slug, name, type, tagline, description, sort_order, rules, sizes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [p.slug, p.name, p.type, p.tagline, p.description, p.sort_order, JSON.stringify(p.rules), JSON.stringify(p.sizes)],
      );
    }
    console.log('[db] seeded default programs');
  }

  // admin user from env (created once, or promoted if exists)
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (adminEmail && adminPassword) {
    const existing = await one('SELECT id, role FROM users WHERE email=$1', [adminEmail]);
    if (!existing) {
      const hash = await bcrypt.hash(adminPassword, 10);
      await q(
        `INSERT INTO users (email, password_hash, name, role, referral_code) VALUES ($1,$2,$3,'admin',$4)`,
        [adminEmail, hash, 'Admin', randomCode(8)],
      );
      console.log(`[db] created admin user ${adminEmail}`);
    } else if (existing.role !== 'admin') {
      await q(`UPDATE users SET role='admin' WHERE id=$1`, [existing.id]);
      console.log(`[db] promoted ${adminEmail} to admin`);
    }
  }

  // say at startup whether the owner (the only person who can make changes) can actually log in and edit
  const ownerEmail = (process.env.OWNER_EMAIL || adminEmail).trim().toLowerCase();
  if (ownerEmail) {
    const o = await one('SELECT role, status FROM users WHERE email=$1', [ownerEmail]);
    console.log(`[db] owner account: ${!o ? 'NOT FOUND' : o.role !== 'admin' ? `NOT AN ADMIN (${o.role})` : o.status !== 'active' ? 'SUSPENDED' : 'ready'}`);
  }
}
