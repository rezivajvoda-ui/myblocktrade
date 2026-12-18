// Anonymous visit counting for the growth page: a random id kept in this browser, and where the visitor first came from.
const KEY = 'mbt_vid';
const SRC = 'mbt_src';

function store(k, v) {
  try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* storage blocked */ }
  return v;
}

export function visitorId() {
  let id = store(KEY);
  if (!id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
    const b = new Uint8Array(12);
    crypto.getRandomValues(b);
    id = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    store(KEY, id);
  }
  return id;
}

// first touch wins: utm_source, then an affiliate link, then the referring website, else direct
function detectSource() {
  const sp = new URLSearchParams(location.search);
  const utm = sp.get('utm_source');
  if (utm) return utm;
  if (sp.get('ref')) return 'affiliate';
  try {
    if (document.referrer) {
      const h = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (h && h !== location.hostname.replace(/^www\./, '')) {
        if (/google\./.test(h)) return 'google';
        if (/(^|\.)t\.co$|twitter|x\.com/.test(h)) return 'x';
        if (/facebook|fb\.com/.test(h)) return 'facebook';
        if (/instagram/.test(h)) return 'instagram';
        if (/youtube|youtu\.be/.test(h)) return 'youtube';
        if (/tiktok/.test(h)) return 'tiktok';
        if (/t\.me|telegram/.test(h)) return 'telegram';
        if (/reddit/.test(h)) return 'reddit';
        if (/discord/.test(h)) return 'discord';
        return h;
      }
    }
  } catch { /* bad referrer */ }
  return 'direct';
}

export function visitorSource() {
  let s = store(SRC);
  if (!s) s = store(SRC, detectSource().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60) || 'direct');
  return s;
}

export function trackView(path) {
  try {
    const body = JSON.stringify({ visitor: visitorId(), source: visitorSource(), path });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/public/track', new Blob([body], { type: 'application/json' }));
    else fetch('/api/public/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch { /* never break the page for stats */ }
}

export const visitorInfo = () => ({ visitor: visitorId(), source: visitorSource() });
