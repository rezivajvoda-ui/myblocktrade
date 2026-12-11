/* Deep-space hero background, ported from the ClavePay front page (rezivajvoda-ui/clavepay, public/index.html)
   and recoloured from violet to forest green; the moon is left out.
   A far sky of dust with a milky band, stars flowing towards you in depth, small tumbling rocks, a few big 3D
   asteroids in front, shooting stars, and a little parallax when the pointer moves. Sets --px / --py on the hero. */
export function startSpace(hero) {
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var cv = hero && hero.querySelector('.space-stars'), cleanups = [];
  var cam = { x: 0, y: 0, tx: 0, ty: 0, touch: false };
  if (hero && !REDUCE) {
    var onMove = function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = hero.getBoundingClientRect();
      cam.tx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1));
      cam.ty = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1));
    };
    var onLeave = function () { cam.tx = 0; cam.ty = 0; };
    hero.addEventListener('pointermove', onMove); hero.addEventListener('pointerleave', onLeave);
    cleanups.push(function () { hero.removeEventListener('pointermove', onMove); hero.removeEventListener('pointerleave', onLeave); });
    cam.touch = !(window.matchMedia && matchMedia('(hover: hover)').matches);
  }
  if (cv && cv.getContext) {
    // three depths: a far sky of dust with a faint milky band (drawn once), stars flowing towards you with small
    // tumbling rocks, and a few big 3D asteroids close to you, in front of the moon, turning very slowly.
    // Now and then a shooting star crosses the sky.
    var fc = hero.querySelector('.space-fore'), fg = fc && fc.getContext ? fc.getContext('2d') : null;
    var g = cv.getContext('2d'), DPR = Math.min(window.devicePixelRatio || 1, 2), W = 0, H = 0, VX = 0, VY = 0, S = 1;
    var stars = [], rocks = [], bigs = [], meteors = [], nextMeteor = 0, deep = null, on = true, raf = 0, lastT = 0, lastVar = '';
    var FAR = 1, NEAR = 0.08, SPEED = 0.0068;   // depth units per second: a star takes a couple of minutes to pass
    var glow = (function () {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var q = c.getContext('2d'), r = q.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.22, 'rgba(238,241,236,.55)'); r.addColorStop(1, 'rgba(124,201,160,0)');
      q.fillStyle = r; q.fillRect(0, 0, 64, 64); return c;
    })();

    // ---- 3D rocks: a lumpy, cratered ball made of small faces, lit from the top left like the moon, with a little violet light from below
    var nh = function (x, y, z) { var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
    var nn = function (x, y, z) {
      var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
      var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf), l = function (a, b, t) { return a + (b - a) * t; };
      return l(l(l(nh(xi, yi, zi), nh(xi + 1, yi, zi), u), l(nh(xi, yi + 1, zi), nh(xi + 1, yi + 1, zi), u), v),
               l(l(nh(xi, yi, zi + 1), nh(xi + 1, yi, zi + 1), u), l(nh(xi, yi + 1, zi + 1), nh(xi + 1, yi + 1, zi + 1), u), v), w);
    };
    var nf = function (x, y, z, o) { var s = 0, a = 0.5, f = 1, t = 0; for (var i = 0; i < o; i++) { s += a * nn(x * f, y * f, z * f); t += a; a *= 0.5; f *= 2.07; } return s / t; };
    var meshes = {};
    function mesh(seed, detail) {
      var key = seed + ':' + detail; if (meshes[key]) return meshes[key];
      var sd = seed * 7919 + 13, rnd = function () { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      var t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
      var F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
      V = V.map(unit);
      for (var d = 0; d < detail; d++) {
        var cache = {}, F2 = [];
        var mid = function (a, b) { var k = a < b ? a + '_' + b : b + '_' + a; if (cache[k] == null) { cache[k] = V.length; V.push(unit([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2])); } return cache[k]; };
        F.forEach(function (f) { var a = mid(f[0], f[1]), b = mid(f[1], f[2]), c = mid(f[2], f[0]); F2.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]); });
        F = F2;
      }
      var o = [rnd() * 50, rnd() * 50, rnd() * 50], ax = [1, 0.62 + rnd() * 0.26, 0.48 + rnd() * 0.3], cr = [];
      for (var k = 0, nc = 7 + (rnd() * 7 | 0); k < nc; k++) cr.push([unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]), 0.1 + Math.pow(rnd(), 1.7) * 0.45]);
      var nV = V.length, P = new Float32Array(nV * 3), VA = new Float32Array(nV), maxR = 0;
      V.forEach(function (v, i) {
        var r = 0.74 + 0.52 * nf(v[0] * 1.1 + o[0], v[1] * 1.1 + o[1], v[2] * 1.1 + o[2], 3) + 0.1 * (nf(v[0] * 4.2 + o[1], v[1] * 4.2 + o[2], v[2] * 4.2 + o[0], 3) - 0.5);
        var al = (0.3 + 0.26 * nf(v[0] * 2.2 + o[2], v[1] * 2.2 + o[0], v[2] * 2.2 + o[1], 3)) * (0.9 + rnd() * 0.2);   // patchy rock, a little grain
        cr.forEach(function (c) {
          var tt = Math.acos(Math.max(-1, Math.min(1, v[0] * c[0][0] + v[1] * c[0][1] + v[2] * c[0][2]))) / c[1], e = (tt - 1) / 0.28;
          if (tt < 1) { r += 0.04 * c[1] - 0.22 * c[1] * (1 - tt * tt); al *= 0.93; } else { r += 0.04 * c[1] * Math.exp(-e * e); if (tt < 1.35) al *= 1.06; }
        });
        P[i * 3] = v[0] * r * ax[0]; P[i * 3 + 1] = v[1] * r * ax[1]; P[i * 3 + 2] = v[2] * r * ax[2]; VA[i] = al;
        maxR = Math.max(maxR, Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
      });
      var nF = F.length, I = new Uint16Array(nF * 3), N = new Float32Array(nF * 3), VN = new Float32Array(nV * 3);
      F.forEach(function (f, j) {
        var a = f[0] * 3, b = f[1] * 3, c = f[2] * 3;
        var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
        if (nx * (P[a] + P[b] + P[c]) + ny * (P[a + 1] + P[b + 1] + P[c + 1]) + nz * (P[a + 2] + P[b + 2] + P[c + 2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
        I[j * 3] = f[0]; I[j * 3 + 1] = f[1]; I[j * 3 + 2] = f[2];
        N[j * 3] = nx / l; N[j * 3 + 1] = ny / l; N[j * 3 + 2] = nz / l;
        for (var q = 0; q < 3; q++) { VN[f[q] * 3] += nx; VN[f[q] * 3 + 1] += ny; VN[f[q] * 3 + 2] += nz; }   // weighted by face size
      });
      for (var i = 0; i < nV; i++) { var l2 = Math.hypot(VN[i * 3], VN[i * 3 + 1], VN[i * 3 + 2]) || 1; VN[i * 3] /= l2; VN[i * 3 + 1] /= l2; VN[i * 3 + 2] /= l2; }
      return (meshes[key] = { P: P, I: I, N: N, VN: VN, VA: VA, nV: nV, nF: nF, maxR: maxR, tv: new Float32Array(nV * 3), tn: new Float32Array(nV * 3) });
    }
    var LT = (function () { var v = [-0.5, -0.68, 0.54], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
    var BL = [0, 0.96, 0.28];                 // soft green light coming up from below
    function rot(ax, an) {                    // rotation matrix about a unit axis
      var c = Math.cos(an), s = Math.sin(an), C = 1 - c, x = ax[0], y = ax[1], z = ax[2];
      return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
    }
    function mul(a, b) { var r = []; for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return r; }
    function rockBody(seed, detail, res, spin) {
      var a = [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1], l = Math.hypot(a[0], a[1], a[2]) || 1;
      var b = { m: mesh(seed, detail), res: res, cv: document.createElement('canvas'), ang: Math.random() * 6.283, drawn: -99, spin: spin,
                axis: [a[0] / l, a[1] / l, a[2] / l], M0: rot([0.6, 0.48, 0.64], Math.random() * 6.283) };
      b.cv.width = b.cv.height = Math.max(8, Math.round(res)); b.cx = b.cv.getContext('2d');
      return b;
    }
    function paint(b) {                       // draw the rock at its current turn into its own small canvas, smoothly shaded pixel by pixel
      var m = b.m, R = mul(rot(b.axis, b.ang), b.M0), n = b.cv.width, sc = n / 2 / m.maxR * 0.97, h = n / 2, P = m.P, T = m.tv, TN = m.tn, VN = m.VN, VA = m.VA, I = m.I, i;
      if (!b.img) { b.img = b.cx.createImageData(n, n); b.zb = new Float32Array(n * n); }
      var d = b.img.data, zb = b.zb; d.fill(0); zb.fill(-1e9);
      for (i = 0; i < m.nV; i++) {
        var j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2], a = VN[j], c = VN[j + 1], e = VN[j + 2];
        T[j] = h + (R[0] * x + R[1] * y + R[2] * z) * sc; T[j + 1] = h + (R[3] * x + R[4] * y + R[5] * z) * sc; T[j + 2] = R[6] * x + R[7] * y + R[8] * z;
        TN[j] = R[0] * a + R[1] * c + R[2] * e; TN[j + 1] = R[3] * a + R[4] * c + R[5] * e; TN[j + 2] = R[6] * a + R[7] * c + R[8] * e;
      }
      var L0 = LT[0], L1 = LT[1], L2 = LT[2], B1 = BL[1], B2 = BL[2];
      for (var f = 0; f < m.nF; f++) {
        var fn = f * 3; if (R[6] * m.N[fn] + R[7] * m.N[fn + 1] + R[8] * m.N[fn + 2] <= -0.05) continue;   // facing away
        var ia = I[fn] * 3, ib = I[fn + 1] * 3, ic = I[fn + 2] * 3;
        var x0 = T[ia], y0 = T[ia + 1], x1 = T[ib], y1 = T[ib + 1], x2 = T[ic], y2 = T[ic + 1];
        var area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(area) < 1e-6) continue;
        var inv = 1 / area, mnx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), mxx = Math.min(n - 1, Math.ceil(Math.max(x0, x1, x2)));
        var mny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), mxy = Math.min(n - 1, Math.ceil(Math.max(y0, y1, y2)));
        for (var py = mny; py <= mxy; py++) {
          var cy = py + 0.5;
          for (var px = mnx; px <= mxx; px++) {
            var cx = px + 0.5;
            var w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * inv, w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * inv, w2 = 1 - w0 - w1;
            if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
            var zz = w0 * T[ia + 2] + w1 * T[ib + 2] + w2 * T[ic + 2], p = py * n + px;
            if (zz <= zb[p]) continue; zb[p] = zz;
            var nx = w0 * TN[ia] + w1 * TN[ib] + w2 * TN[ic], ny = w0 * TN[ia + 1] + w1 * TN[ib + 1] + w2 * TN[ic + 1], nz = w0 * TN[ia + 2] + w1 * TN[ib + 2] + w2 * TN[ic + 2];
            var nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= nl; ny *= nl; nz *= nl;
            var al = w0 * VA[ia / 3] + w1 * VA[ib / 3] + w2 * VA[ic / 3];
            var dif = nx * L0 + ny * L1 + nz * L2; dif = dif > 0 ? Math.pow(dif, 0.85) : 0;
            var bo = ny * B1 + nz * B2; bo = bo > 0 ? bo * 0.05 : 0;                      // a faint green glow from below
            var val = al * (0.03 + 0.97 * dif) * 255, q = p * 4;
            d[q] = val * 0.92 + bo * 40 + 3; d[q + 1] = val * 0.98 + bo * 170 + 6; d[q + 2] = val * 0.94 + bo * 110 + 4; d[q + 3] = 255;
          }
        }
      }
      b.cx.putImageData(b.img, 0, 0);
      b.drawn = b.ang;
    }
    function spawn(s, far) {
      s.x = (Math.random() * 2 - 1) * 1.5; s.y = (Math.random() * 2 - 1) * 1.1;
      s.z = far ? FAR - Math.random() * 0.08 : NEAR + Math.random() * (FAR - NEAR);
      s.b = 0.35 + Math.random() * 0.65; s.p = Math.random() * 6.28; s.w = 0.4 + Math.random() * 1.6;
      s.v = Math.random() < 0.14; s.k = Math.random() < 0.06 ? 1.6 : 1;
      return s;
    }
    function rock(far, old) {                 // a small rock flowing past with the stars
      var r = old || { body: rockBody(1 + (Math.random() * 6 | 0), 2, 30 * Math.max(1.3, DPR), (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.06)) };
      do { r.x = (Math.random() * 2 - 1) * 1.4; r.y = (Math.random() * 2 - 1) * 0.9; } while ((r.x / 0.42) * (r.x / 0.42) + (r.y / 0.3) * (r.y / 0.3) < 1);   // keep the middle clear for the graphic
      r.z = far ? FAR : 0.34 + Math.random() * 0.66; r.s = 0.0026 + Math.random() * 0.0066;
      r.vx = (Math.random() - 0.5) * 0.01;
      return r;
    }
    function sky() {                         // the far sky: faint clouds, a milky band of dust, thousands of tiny stars
      var c = document.createElement('canvas'), cw = W * 1.12, ch = H * 1.12, k = DPR;
      c.width = Math.max(1, Math.round(cw * k)); c.height = Math.max(1, Math.round(ch * k));
      var q = c.getContext('2d'); q.scale(k, k);
      var cloud = function (x, y, r, col) { var gr = q.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(31,107,71,0)'); q.fillStyle = gr; q.fillRect(x - r, y - r, r * 2, r * 2); };
      [[0.18, 0.3, 0.34, 'rgba(31,107,71,0.045)'], [0.84, 0.22, 0.3, 'rgba(31,107,71,0.04)'], [0.6, 0.5, 0.4, 'rgba(124,201,160,0.014)'], [0.95, 0.62, 0.22, 'rgba(31,107,71,0.03)']].forEach(function (b) {
        for (var j = 0; j < 6; j++) cloud((b[0] + (Math.random() - 0.5) * 0.12) * cw, (b[1] + (Math.random() - 0.5) * 0.1) * ch, b[2] * cw * (0.5 + Math.random() * 0.6), b[3]);
      });
      // the band runs from low on the left to high on the right
      var ax = -0.05 * cw, ay = 0.92 * ch, bx = 1.05 * cw, by = 0.04 * ch, len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, wid = 0.13 * Math.max(cw, ch);
      var gauss = function () { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; };
      for (var j = 0; j < 46; j++) { var t = Math.random(), o = gauss() * wid * 0.6; cloud(ax + ux * len * t - uy * o, ay + uy * len * t + ux * o, wid * (0.5 + Math.random() * 0.9), j % 3 ? 'rgba(31,107,71,0.045)' : 'rgba(124,201,160,0.02)'); }
      for (var j = 0; j < 14; j++) { var t = Math.random(), o = gauss() * wid * 0.25; cloud(ax + ux * len * t - uy * o, ay + uy * len * t + ux * o, wid * (0.25 + Math.random() * 0.35), 'rgba(0,3,2,0.22)'); }   // dark lanes of dust
      var n = Math.round(cw * ch / 95), cols = ['238,241,236', '238,241,236', '206,236,218', '170,230,195', '255,236,210'];
      for (var i = 0; i < n; i++) {
        var x, y;
        if (Math.random() < 0.62) { var t = Math.random(), o = gauss() * wid; x = ax + ux * len * t - uy * o; y = ay + uy * len * t + ux * o; }
        else { x = Math.random() * cw; y = Math.random() * ch; }
        var a = Math.pow(Math.random(), 2.4) * 0.5 + 0.03, sz = Math.random() < 0.92 ? 0.55 + Math.random() * 0.35 : 1 + Math.random() * 0.5;
        q.fillStyle = 'rgba(' + cols[(Math.random() * cols.length) | 0] + ',' + a.toFixed(3) + ')'; q.fillRect(x, y, sz, sz);
      }
      return c;
    }
    function bigRocks() {                    // the close asteroids, each kept in a band at the left or right edge so the middle stays clear
      var phone = W < 640, base = Math.max(40, Math.min(80, 0.062 * Math.min(W, H * 1.4)));
      // [x, y, size, band from, band to]
      var slots = phone ? [[0.06, 0.2, 0.6, -0.04, 0.1], [0.94, 0.5, 0.7, 0.9, 1.04], [0.05, 0.66, 0.45, -0.04, 0.1]]
                        : [[0.08, 0.3, 0.62, 0.02, 0.17], [0.93, 0.17, 0.56, 0.84, 0.98], [0.9, 0.66, 0.66, 0.83, 0.98], [0.15, 0.08, 0.36, 0.03, 0.18], [0.86, 0.42, 0.3, 0.82, 0.96]];
      return slots.map(function (s, i) {
        var size = base * s[2] * (0.9 + Math.random() * 0.2);
        return { x: s[0] * W, y: (s[1] + (Math.random() - 0.5) * 0.04) * H, size: size, x0: s[3] * W, x1: s[4] * W,
                 vx: (Math.random() - 0.5) * 3, vy: 3 + 7 * s[2] + Math.random() * 2,
                 body: rockBody(11 + i * 3 + (Math.random() * 3 | 0), size > 50 ? 4 : 3, Math.min(240, size * Math.min(2.4, DPR * 1.3)), (i % 2 ? -1 : 1) * (0.022 + Math.random() * 0.03)) };
      });
    }
    var build = function () {
      var r = hero.getBoundingClientRect(); if (!r.width) return false;
      W = r.width; H = r.height; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      if (fc) { fc.width = Math.round(W * DPR); fc.height = Math.round(H * DPR); }
      VX = W / 2; VY = H * 0.36; S = 0.36 * Math.max(W, H * 1.4);
      var n = Math.round(Math.min(1700, W * H / 620)); stars = [];
      for (var i = 0; i < n; i++) stars.push(spawn({}, false));
      rocks = []; for (var j = 0; j < 15; j++) rocks.push(rock(false));
      bigs = fg ? bigRocks() : [];
      bigs.forEach(function (b) { paint(b.body); }); rocks.forEach(function (q) { paint(q.body); });
      deep = sky();
      return true;
    };
    function meteor(t) {                     // a shooting star: a quick bright streak on one side of the sky, heading away from the middle
      var dir = Math.random() < 0.5 ? -1 : 1, an = 0.5 + Math.random() * 0.4, M = Math.max(W, H);
      meteors.push({ t0: t, x: W * (dir < 0 ? 0.18 + Math.random() * 0.2 : 0.62 + Math.random() * 0.2), y: H * (0.03 + Math.random() * 0.22), dx: Math.cos(an) * dir, dy: Math.sin(an),
                     v: M * (0.42 + Math.random() * 0.2), life: 0.85 + Math.random() * 0.4, len: M * (0.12 + Math.random() * 0.07), w: 1.5 + Math.random() * 0.8 });
    }
    var draw = function (t) {
      var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
      if (!REDUCE) {
        cam.x += (cam.tx - cam.x) * Math.min(1, dt * 2.2); cam.y += (cam.ty - cam.y) * Math.min(1, dt * 2.2);
        var v = cam.x.toFixed(3) + ',' + cam.y.toFixed(3);
        if (v !== lastVar) { lastVar = v; hero.style.setProperty('--px', cam.x.toFixed(3)); hero.style.setProperty('--py', cam.y.toFixed(3)); }
      }
      g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
      if (deep) g.drawImage(deep, -W * 0.06 - cam.x * 5, -H * 0.06 - cam.y * 4, W * 1.12, H * 1.12);
      var cx0 = -cam.x, cy0 = -cam.y * 0.66, lastFill = '';
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        if (!REDUCE) s.z -= SPEED * dt * (0.6 + 0.4 * s.b);
        var near = 1 - s.z, par = 6 + 50 * near * near * near;                 // nearer moves more when you look around
        var sx = VX + s.x / s.z * S + cx0 * par, sy = VY + s.y / s.z * S + cy0 * par;
        if (s.z < NEAR || sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) { if (!REDUCE) spawn(s, true); continue; }
        var tw = REDUCE ? 1 : 0.65 + 0.35 * Math.sin(t * 0.001 * s.w + s.p);
        var fade = Math.min(1, (FAR - s.z) / 0.12, (s.z - NEAR) / 0.06);       // fade in from the distance, out as it passes you
        var a = s.b * (0.26 + 0.74 * near) * tw * fade, size = (0.6 + 1.9 * near * Math.sqrt(near)) * s.k;
        if (a < 0.03) continue;
        g.globalAlpha = Math.min(1, a);
        if (size > 1.6) { var gs = size * 4.2; g.drawImage(glow, sx - gs / 2, sy - gs / 2, gs, gs); }
        else { var f = s.v ? '#AEE6C7' : near < 0.45 ? '#D2E6DA' : '#EEF1EC'; if (f !== lastFill) { g.fillStyle = f; lastFill = f; } g.fillRect(sx - size / 2, sy - size / 2, size, size); }
      }
      // shooting stars, every ten seconds or so
      if (!REDUCE) {
        if (!nextMeteor) nextMeteor = t + 2600 + Math.random() * 2400;
        else if (t > nextMeteor) { meteor(t); nextMeteor = t + 8000 + Math.random() * 9000; }
      }
      for (var k = meteors.length - 1; k >= 0; k--) {
        var me = meteors[k], age = (t - me.t0) / 1000, p = age / me.life;
        if (p >= 1) { meteors.splice(k, 1); continue; }
        var hx = me.x + me.dx * me.v * age, hy = me.y + me.dy * me.v * age, tl = me.len * Math.min(1, age * 4);
        var al = Math.min(1, p * 6) * Math.pow(1 - p, 0.8), tx = hx - me.dx * tl, ty = hy - me.dy * tl;
        var gr = g.createLinearGradient(tx, ty, hx, hy); gr.addColorStop(0, 'rgba(124,201,160,0)'); gr.addColorStop(0.65, 'rgba(214,244,226,' + (0.45 * al).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,255,255,' + al.toFixed(3) + ')');
        g.globalAlpha = 1; g.strokeStyle = gr; g.lineWidth = me.w; g.lineCap = 'round';
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx, hy); g.stroke();
        g.globalAlpha = al; g.drawImage(glow, hx - 9, hy - 9, 18, 18);
      }
      // the small rocks flowing with the stars (one of the next few gets re-lit each frame as it turns)
      var budget = 2, stale = [];
      rocks.sort(function (a, b) { return b.z - a.z; });
      rocks.forEach(function (q, idx) {
        if (!REDUCE) { q.z -= SPEED * 0.8 * dt; q.x += q.vx * dt; q.body.ang += q.body.spin * dt; }
        var near = 1 - q.z, sx = VX + q.x / q.z * S, sy = VY + q.y / q.z * S, sz = q.s / q.z * S;   // straight paths, they don't follow the pointer
        if (q.z < 0.2 || sx < -80 || sx > W + 80 || sy < -80 || sy > H + 80) { if (!REDUCE) rock(true, q); return; }
        g.globalAlpha = Math.min(1, 0.35 + near * 0.75) * Math.min(1, (FAR - q.z) / 0.15);
        g.drawImage(q.body.cv, sx - sz, sy - sz, sz * 2, sz * 2);
        stale.push([Math.abs(q.body.ang - q.body.drawn) * sz, q.body]);
      });
      if (fg) {
        var fk = fc.width / W; fg.setTransform(fk, 0, 0, fk, 0, 0); fg.clearRect(0, 0, W, H); fg.globalAlpha = 1; fg.imageSmoothingQuality = 'high';
        bigs.forEach(function (b) {
          if (!REDUCE) {
            b.x += b.vx * dt; b.y += b.vy * dt; b.body.ang += b.body.spin * dt;
            var m = b.size;                       // drifts down its side band; gone off the bottom, it comes back in at the top of the same band
            if (b.x < b.x0 || b.x > b.x1) { b.vx = -b.vx; b.x = Math.max(b.x0, Math.min(b.x1, b.x)); }
            if (b.y > H + m) { b.y = -m; b.x = b.x0 + Math.random() * (b.x1 - b.x0); }
          }
          var x = b.x, y = b.y;
          fg.drawImage(b.body.cv, x - b.size / 2, y - b.size / 2, b.size, b.size);
          stale.push([Math.abs(b.body.ang - b.body.drawn) * b.size * 2, b.body]);
        });
      }
      stale.sort(function (a, b) { return b[0] - a[0]; });
      for (var j = 0; j < stale.length && budget > 0; j++) { if (stale[j][0] < 0.5) break; paint(stale[j][1]); budget--; }
      g.globalAlpha = 1;
    };
    var loop = function (t) { raf = 0; if (!on || !W) return; draw(t); if (!REDUCE) raf = requestAnimationFrame(loop); };
    var kick = function () { if (!W) build(); if (on && !raf && W) { lastT = 0; raf = requestAnimationFrame(loop); } };
    if ('IntersectionObserver' in window) { var io2 = new IntersectionObserver(function (es) { on = es[0].isIntersecting; kick(); }); io2.observe(hero); cleanups.push(function () { io2.disconnect(); }); }
    if ('ResizeObserver' in window) {
      var last = 0, rt;
      var ro2 = new ResizeObserver(function () { var w = hero.getBoundingClientRect().width; if (Math.abs(w - last) < 2) return; last = w; clearTimeout(rt); rt = setTimeout(function () { build(); kick(); }, 120); }); ro2.observe(hero);
      cleanups.push(function () { ro2.disconnect(); clearTimeout(rt); });
    } else kick();
    cleanups.push(function () { on = false; if (raf) cancelAnimationFrame(raf); raf = 0; });
  }

  return function () { cleanups.forEach(function (f) { f(); }); };
}
