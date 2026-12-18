// Draws a shareable certificate as a PNG in the browser: "Funded trader" or "Payout".
const W = 1600, H = 1131;
const FONT = "'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, sans-serif";

function mark(ctx, x, y, s) {
  const k = s / 100;
  const r = (rx, ry, w, h, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x + rx * k, y + ry * k, w * k, h * k, 4.5 * k); ctx.fill(); };
  ctx.strokeStyle = '#7CC9A0'; ctx.lineWidth = 5.5 * k; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 50 * k, y + 3 * k); ctx.lineTo(x + 50 * k, y + 18 * k); ctx.moveTo(x + 50 * k, y + 82 * k); ctx.lineTo(x + 50 * k, y + 97 * k); ctx.stroke();
  r(23, 19, 25, 30, '#2E8B5C'); r(52, 19, 25, 30, '#7CC9A0'); r(23, 51, 25, 30, '#1F6B47'); r(52, 51, 25, 30, '#2E8B5C');
}

function fit(ctx, text, max, weight, start) {
  let size = start;
  do { ctx.font = `${weight} ${size}px ${FONT}`; size -= 2; } while (ctx.measureText(text).width > max && size > 20);
}

export async function makeCertificate({ kind, name, amount, size, program, date, ref, instant }) {
  try { await document.fonts.load(`800 40px 'Hanken Grotesk Variable'`); await document.fonts.load(`500 20px 'Hanken Grotesk Variable'`); } catch { /* falls back */ }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // background: near black with a forest-green glow, like the website
  ctx.fillStyle = '#050806'; ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W * 0.82, H * 0.12, 40, W * 0.82, H * 0.12, W * 0.75);
  g.addColorStop(0, 'rgba(46,139,92,.38)'); g.addColorStop(1, 'rgba(46,139,92,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W * 0.08, H * 0.95, 20, W * 0.08, H * 0.95, W * 0.5);
  g.addColorStop(0, 'rgba(124,201,160,.16)'); g.addColorStop(1, 'rgba(124,201,160,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(214,240,226,${0.08 + rnd() * 0.35})`; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, rnd() * 1.6 + 0.3, 0, 7); ctx.fill(); }
  // frame
  ctx.strokeStyle = 'rgba(124,201,160,.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(48, 48, W - 96, H - 96, 28); ctx.stroke();
  ctx.strokeStyle = 'rgba(124,201,160,.12)';
  ctx.beginPath(); ctx.roundRect(64, 64, W - 128, H - 128, 20); ctx.stroke();

  // brand
  mark(ctx, 120, 112, 64);
  ctx.fillStyle = '#EAF5EF'; ctx.font = `700 34px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.fillText('My Block Trade', 200, 145);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(234,245,239,.55)'; ctx.font = `500 24px ${FONT}`;
  ctx.fillText('myblocktrade.com', W - 120, 145);
  ctx.textAlign = 'left';

  const title = kind === 'payout' ? 'Payout certificate' : 'Funded trader';
  const line = kind === 'payout' ? 'has been paid a performance reward of' : instant ? 'now trades a funded account of' : 'passed the evaluation and now trades a funded account of';
  const big = kind === 'payout' ? amount : size;

  ctx.fillStyle = '#7CC9A0'; ctx.font = `600 30px ${FONT}`;
  ctx.fillText(title, 120, 330);
  ctx.fillStyle = '#FFFFFF'; fit(ctx, name, W - 240, 800, 112);
  ctx.fillText(name, 116, 440);
  ctx.fillStyle = 'rgba(234,245,239,.72)'; ctx.font = `500 32px ${FONT}`;
  ctx.fillText(line, 120, 540);
  // the number
  ctx.font = `800 188px ${FONT}`;
  const ng = ctx.createLinearGradient(0, 600, 0, 800);
  ng.addColorStop(0, '#D6F0E2'); ng.addColorStop(1, '#4FB386');
  ctx.fillStyle = ng; fit(ctx, big, W - 240, 800, 188);
  ctx.fillText(big, 112, 690);

  // footer facts
  const facts = [['Program', program], ['Date', date], ['Reference', ref]].filter((f) => f[1]);
  let x = 120;
  for (const [k, v] of facts) {
    ctx.fillStyle = 'rgba(234,245,239,.5)'; ctx.font = `500 22px ${FONT}`; ctx.fillText(k, x, 900);
    ctx.fillStyle = '#EAF5EF'; ctx.font = `700 30px ${FONT}`; ctx.fillText(v, x, 942);
    x += Math.max(300, ctx.measureText(v).width + 90);
  }
  // seal
  ctx.save(); ctx.translate(W - 230, 880);
  ctx.strokeStyle = 'rgba(124,201,160,.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 104, 0, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(124,201,160,.25)'; ctx.beginPath(); ctx.arc(0, 0, 90, 0, 7); ctx.stroke();
  mark(ctx, -42, -54, 84);
  ctx.fillStyle = '#7CC9A0'; ctx.font = `700 18px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(kind === 'payout' ? 'PAID' : 'FUNDED', 0, 60);
  ctx.restore();

  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  return { blob, url: URL.createObjectURL(blob) };
}

export async function downloadCertificate(opts, filename) {
  const { url } = await makeCertificate(opts);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
