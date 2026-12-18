// Telegram alerts for the team. The bot token lives in the TELEGRAM_BOT_TOKEN variable on Railway;
// chat IDs and which events to send are in the dashboard settings. Never throws: alerts must not break the app.
import { getSettings } from './db.js';

export const TELEGRAM_EVENTS = {
  order_paid: 'A challenge or activation fee is paid',
  passed: 'A trader passes and needs review or a fee',
  payout_requested: 'A trader asks for a payout',
  kyc: 'A trader sends ID for checking',
  failed: 'An account hits a loss limit',
};

export function telegramReady() {
  return !!process.env.TELEGRAM_BOT_TOKEN;
}

export async function telegram(event, text) {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return { sent: 0, reason: 'no_token' };
    const s = await getSettings();
    const ids = String(s.telegram_chat_ids || '').split(/[\s,]+/).filter(Boolean);
    if (!ids.length) return { sent: 0, reason: 'no_chats' };
    if (event !== 'test' && !(s.telegram_events || {})[event]) return { sent: 0, reason: 'off' };
    let sent = 0;
    const errors = [];
    await Promise.all(ids.map(async (chat_id) => {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) sent++;
      else errors.push(`${chat_id}: ${(await r.json().catch(() => ({}))).description || r.status}`);
    }));
    if (errors.length) console.warn('[telegram]', errors.join('; '));
    return { sent, errors };
  } catch (e) {
    console.warn('[telegram] failed:', e.message);
    return { sent: 0, reason: e.message };
  }
}

// fire and forget
export const alert = (event, text) => { telegram(event, text).catch(() => {}); };
