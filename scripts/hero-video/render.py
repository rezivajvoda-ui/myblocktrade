"""My Block Trade hero loop v2 — storyboard: Trade -> Transform -> Track earnings.
Glass candlestick chart -> candles stream into a 3D Bitcoin coin (orbit ring) -> coin flips, the ₿ becomes a +
-> a glass wallet forms around it -> the wallet dissolves back into the chart. 7 s seamless loop, 1920x1080, 30 fps.
No text, logos, amounts, percentages or arrows.

usage:  python3 render2.py stills 0,1.6,2.9   |   python3 render2.py video master.mkv
"""
import math, os, subprocess, sys
import cairocffi as cairo
import cv2
import numpy as np

W, H, FPS, T = 1920, 1080, 30, 7.0
SUBJECT_ONLY = True  # black background: the site draws the space behind it and blends the video with 'screen'
CX, CY = W / 2, H / 2
TAU = math.tau

def hexrgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

BG = hexrgb('0B2F24'); MINT = hexrgb('9BF0C4'); MINT_HI = hexrgb('E2FFF0'); GREEN = hexrgb('3FBF84')
DEEP = hexrgb('145A41'); DEEPER = hexrgb('0D3F2F')
rng = np.random.default_rng(3)

def clamp01(x): return np.clip(x, 0.0, 1.0)
def smooth(x): x = clamp01(x); return x * x * (3 - 2 * x)
def ease_io(x): x = clamp01(x); return np.where(x < 0.5, 4 * x ** 3, 1 - (-2 * x + 2) ** 3 / 2)
def ease_out(x): x = clamp01(x); return 1 - (1 - x) ** 3
def lerp(a, b, m): return a + (b - a) * m
def wave(t, k=1, ph=0.0): return math.sin(TAU * k * t / T + ph)
def rgba(c, a): return (c[0], c[1], c[2], max(0.0, min(1.0, float(a))))
def f(x): return float(x)

def rrect(ctx, x, y, w, h, r):
    r = max(0.0, min(r, w / 2, h / 2))
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0); ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi); ctx.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    ctx.close_path()


# ============================================================ deep-space background with parallax layers
PAD_X, PAD_Y = 140, 90  # oversize so layers can drift without showing edges
LW, LH = W + 2 * PAD_X, H + 2 * PAD_Y

def value_noise(h, w, octaves, seed, base=4):
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32); amp, tot = 1.0, 0.0
    for o in range(octaves):
        gh, gw = base * 2 ** o, int(base * 2 ** o * w / h)
        g = r.random((gh + 1, gw + 1)).astype(np.float32)
        out += amp * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC); tot += amp; amp *= 0.5
    return out / tot

def bgr(c): return np.array(c[::-1], np.float32) * 255

def make_far_layer():
    yy, xx = np.mgrid[0:LH, 0:LW].astype(np.float32)
    img = np.zeros((LH, LW, 3), np.float32) + bgr(hexrgb('010705'))
    # nebula clouds (forest greens)
    n1 = value_noise(LH, LW, 6, 1); n2 = value_noise(LH, LW, 5, 2, base=3)
    cloud = np.clip((n1 - 0.42) * 2.2, 0, 1) ** 1.6
    wisps = np.clip((n2 - 0.5) * 3.0, 0, 1) ** 2
    # milky-way band: diagonal from lower-left to upper-right
    d = ((xx - LW * 0.5) * 0.42 + (yy - LH * 0.5) * 0.91)
    band = np.exp(-(d / 260.0) ** 2)
    img += bgr(hexrgb('0E3B2B')) * (cloud * (0.35 + 0.9 * band))[..., None]
    img += bgr(hexrgb('2A8A62')) * (wisps * band * 0.55)[..., None]
    img += bgr(hexrgb('123F30')) * (band * 0.35)[..., None]
    # dark dust lane through the band
    lane = np.exp(-((d - 40) / 70.0) ** 2) * np.clip((value_noise(LH, LW, 5, 7) - 0.35) * 2, 0, 1)
    img *= (1 - 0.55 * lane)[..., None]
    img = np.clip(img, 0, 255).astype(np.uint8)
    # stars, denser in the band
    r = np.random.default_rng(9)
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, LW, LH)
    a = np.ndarray((LH, LW, 4), np.uint8, buffer=surf.get_data()); a[:, :, :3] = img; a[:, :, 3] = 255; surf.mark_dirty()
    ctx = cairo.Context(surf)
    for _ in range(5200):
        x, y = r.uniform(0, LW), r.uniform(0, LH)
        dd = ((x - LW * 0.5) * 0.42 + (y - LH * 0.5) * 0.91)
        if r.random() > 0.35 + 0.65 * math.exp(-(dd / 300.0) ** 2): continue
        m = r.random() ** 3
        col = (0.80 + 0.2 * r.random(), 1.0, 0.88 + 0.1 * r.random())
        ctx.set_source_rgba(*col, 0.25 + 0.6 * m); ctx.arc(x, y, 0.45 + 1.1 * m, 0, TAU); ctx.fill()
    # distant spiral galaxy
    gx, gy = LW * 0.64, LH * 0.16
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(-0.45); ctx.scale(1, 0.38)
    core = cairo.RadialGradient(0, 0, 0, 0, 0, 120)
    core.add_color_stop_rgba(0, *rgba(MINT_HI, 0.55)); core.add_color_stop_rgba(0.15, *rgba(MINT, 0.25)); core.add_color_stop_rgba(1, *rgba(GREEN, 0))
    ctx.arc(0, 0, 120, 0, TAU); ctx.set_source(core); ctx.fill()
    for arm in range(2):
        for k in range(220):
            u = k / 220
            ang = arm * math.pi + u * 3.6
            rr = 10 + u * 105
            ctx.set_source_rgba(*rgba(MINT, 0.10 * (1 - u))); ctx.arc(rr * math.cos(ang) + r.normal(0, 4), rr * math.sin(ang) + r.normal(0, 4), 2.2 * (1 - u) + 0.6, 0, TAU); ctx.fill()
    ctx.restore()
    # small distant ringed planet
    px, py, pr = LW * 0.83, LH * 0.25, 38
    ctx.save(); ctx.translate(px, py); ctx.rotate(-0.35)
    ctx.set_line_width(3); ctx.set_source_rgba(*rgba(MINT, 0.35)); ctx.save(); ctx.scale(1, 0.28); ctx.arc(0, 0, pr * 2.0, math.pi, TAU); ctx.restore(); ctx.stroke()
    pg = cairo.RadialGradient(-pr * 0.4, -pr * 0.4, 2, 0, 0, pr)
    pg.add_color_stop_rgba(0, *rgba(hexrgb('6FCF9F'), 1)); pg.add_color_stop_rgba(0.6, *rgba(hexrgb('1F6E50'), 1)); pg.add_color_stop_rgba(1, *rgba(hexrgb('06221A'), 1))
    ctx.arc(0, 0, pr, 0, TAU); ctx.set_source(pg); ctx.fill()
    ctx.set_source_rgba(*rgba(MINT, 0.55)); ctx.save(); ctx.scale(1, 0.28); ctx.arc(0, 0, pr * 2.0, 0, math.pi); ctx.restore(); ctx.stroke()
    ctx.restore()
    surf.flush()
    out = a[:, :, :3].copy()
    return cv2.GaussianBlur(out, (0, 0), 0.6)

def sphere_layer(cx, cy, R, light, albedo_fn, tint, rim_col, rim_w, h=LH, w=LW):
    """lit sphere (premultiplied BGR + alpha) on a transparent layer"""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = (xx - cx) / R, (yy - cy) / R
    rr = nx ** 2 + ny ** 2
    inside = rr <= 1.0
    nz = np.sqrt(np.clip(1 - rr, 0, 1))
    L = np.array(light, np.float32); L /= np.linalg.norm(L)
    lam = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    shade = 0.04 + 0.96 * lam ** 0.85
    alb = albedo_fn(nx, ny, nz)
    col = bgr(tint)[None, None, :] * (alb * shade)[..., None]
    # atmospheric rim on the lit side
    rim = np.clip((np.sqrt(rr) - (1 - rim_w)) / rim_w, 0, 1) ** 2 * np.clip(nx * L[0] + ny * L[1] + 0.25, 0, 1)
    col += bgr(rim_col) * (rim * 1.4)[..., None]
    alpha = np.clip((1.0 - np.sqrt(rr)) * R / 1.5, 0, 1) * inside
    # outer glow halo
    halo = np.exp(-np.clip(np.sqrt(rr) - 1, 0, None) * R / 26.0) * (~inside) * np.clip(nx * L[0] + ny * L[1] + 0.4, 0, 1) * 0.55
    col_out = col * alpha[..., None] + bgr(rim_col) * (halo * 0.9)[..., None]
    a_out = np.maximum(alpha, halo * 0.6)
    return np.clip(col_out, 0, 255).astype(np.uint8), (np.clip(a_out, 0, 1) * 255).astype(np.uint8)

def make_mid_layer():
    tex = value_noise(LH, LW, 7, 21)
    tex2 = value_noise(LH, LW, 4, 22, base=2)
    rr_ = np.random.default_rng(5)
    craters = [(rr_.uniform(-0.75, 0.75), rr_.uniform(-0.75, 0.75), rr_.uniform(0.04, 0.16)) for _ in range(18)]
    maria = value_noise(LH, LW, 3, 41, base=2)
    Lm = np.array([0.75, 0.45]); Lm /= np.linalg.norm(Lm)
    def moon_albedo(nx, ny, nz):
        al = 0.70 + 0.22 * (tex - 0.5) + 0.10 * (tex2 - 0.5)
        al = al - 0.26 * np.clip((maria - 0.52) * 4, 0, 1)  # dark maria
        for (cx_, cy_, cr) in craters:
            vx, vy = (nx - cx_) / cr, (ny - cy_) / cr
            d = np.sqrt(vx ** 2 + vy ** 2)
            inside = np.clip(1 - d, 0, 1) > 0
            al = al + np.where(inside, -0.05 - 0.22 * (vx * Lm[0] + vy * Lm[1]), 0) + 0.07 * np.exp(-((d - 1.0) / 0.12) ** 2)
        return np.clip(al, 0, 1.2) * (0.75 + 0.25 * nz)
    # moon, upper left, lit from the lower right (towards the scene centre)
    mx, my, mr = PAD_X + 300, PAD_Y + 300, 172
    m_col, m_a = sphere_layer(mx, my, mr, (0.75, 0.45, 0.45), moon_albedo, hexrgb('BFE3CF'), MINT, 0.06)
    # big banded gas giant, lower right, partly off-frame
    bands = value_noise(LH, LW, 3, 31, base=2)
    def giant_albedo(nx, ny, nz):
        lat = ny * 0.92 + nx * 0.38
        return 0.40 + 0.30 * np.sin(lat * 13 + bands * 3.2) + 0.14 * np.sin(lat * 41 + bands) + 0.20 * bands
    gx, gy, gr = PAD_X + W + 60, PAD_Y + H + 420, 760
    g_col, g_a = sphere_layer(gx, gy, gr, (-0.70, -0.65, 0.35), giant_albedo, hexrgb('2E7D5B'), MINT, 0.05)
    # combine (giant over moon not needed: they don't overlap)
    a = np.maximum(m_a, g_a)
    col = cv2.add(m_col, g_col)
    return col, a

FAR = None if SUBJECT_ONLY else make_far_layer()
MID_COL, MID_A = (None, None) if SUBJECT_ONLY else make_mid_layer()

# asteroids: (x, y, size, depth, seed) — depth > 1 means in front of the subject (blurred)
ROCKS = [
    (0.07, 0.58, 34, 0.7, 1), (0.91, 0.47, 26, 0.6, 2), (0.30, 0.10, 18, 0.45, 3),
    (0.70, 0.86, 22, 0.75, 4), (0.97, 0.90, 95, 1.6, 5), (0.02, 0.06, 70, 1.5, 6),
]
def rock_poly(seed, size):
    r = np.random.default_rng(seed)
    n = r.integers(8, 12)
    angs = np.sort(r.uniform(0, TAU, n))
    rad = size * r.uniform(0.65, 1.0, n)
    return np.stack([rad * np.cos(angs), rad * np.sin(angs)], 1)
ROCK_SHAPES = [rock_poly(sd, sz) for (_, _, sz, _, sd) in ROCKS]

def cam(t):
    return 30 * wave(t, 1, 0.0), 18 * wave(t, 1, 1.4)

def draw_rock(ctx, poly, x, y, ang, a, light_dir=(-0.8, -0.2)):
    c, s_ = math.cos(ang), math.sin(ang)
    P = [(x + px * c - py * s_, y + px * s_ + py * c) for px, py in poly]
    cxr, cyr = x - light_dir[0] * 6, y - light_dir[1] * 6
    n = len(P)
    for i in range(n):
        p1, p2 = P[i], P[(i + 1) % n]
        mxp, myp = (p1[0] + p2[0]) / 2 - x, (p1[1] + p2[1]) / 2 - y
        L = math.hypot(mxp, myp) + 1e-6
        lit = max(0.0, (mxp * -light_dir[0] + myp * -light_dir[1]) / L)
        b = 0.08 + 0.60 * lit
        ctx.move_to(cxr, cyr); ctx.line_to(*p1); ctx.line_to(*p2); ctx.close_path()
        ctx.set_source_rgba(0.03 + 0.16 * b, 0.06 + 0.30 * b, 0.05 + 0.22 * b, a); ctx.fill()
    ctx.set_line_width(1.2)
    for i in range(n):
        p1, p2 = P[i], P[(i + 1) % n]
        mxp, myp = (p1[0] + p2[0]) / 2 - x, (p1[1] + p2[1]) / 2 - y
        L = math.hypot(mxp, myp) + 1e-6
        lit = max(0.0, (mxp * -light_dir[0] + myp * -light_dir[1]) / L)
        if lit > 0.3:
            ctx.set_source_rgba(*rgba(MINT, 0.40 * lit * a)); ctx.move_to(*p1); ctx.line_to(*p2); ctx.stroke()

# twinkling near stars
NS = 90
NSTAR = dict(x=rng.uniform(0, W, NS), y=rng.uniform(0, H, NS), s=rng.uniform(0.8, 2.2, NS), tw=rng.choice([1, 2, 3], NS), ph=rng.uniform(0, TAU, NS))
FLARES = [(0.16, 0.20), (0.86, 0.16), (0.55, 0.06), (0.95, 0.66), (0.40, 0.93)]

def background(t):
    cx_, cy_ = cam(t)
    def shift(img, k, interp=cv2.INTER_LINEAR):
        M = np.float32([[1, 0, -PAD_X + cx_ * k], [0, 1, -PAD_Y + cy_ * k]])
        return cv2.warpAffine(img, M, (W, H), flags=interp, borderMode=cv2.BORDER_REFLECT)
    far = shift(FAR, 0.25)
    mc, ma = shift(MID_COL, 0.55), shift(MID_A, 0.55)
    inv = cv2.cvtColor(255 - ma, cv2.COLOR_GRAY2BGR)
    out = cv2.add(cv2.multiply(far, inv, scale=1 / 255), mc)
    return out
# ============================================================ chart
NC, SP, BW = 14, 68, 36
CHART_L = CX - (NC - 1) * SP / 2
def make_candles():
    r = np.random.default_rng(23)
    closes = [0, 3.0, 1.0, 4.6, 2.3, 5.6, 3.6, 6.9, 5.0, 8.8, 6.8, 10.4, 8.6, 12.2]
    prev, rows = -1.3, []
    for c in closes:
        o = prev; hi = max(o, c) + abs(r.normal(0, 0.8)) + 0.35; lo = min(o, c) - abs(r.normal(0, 0.8)) - 0.35
        rows.append((o, c, hi, lo)); prev = c
    arr = np.array(rows); mn, mx = arr[:, 3].min(), arr[:, 2].max()
    top, bot = CY - 185, CY + 185
    to_y = lambda v: bot - (v - mn) / (mx - mn) * (bot - top)
    out = []
    for j, (o, c, hi, lo) in enumerate(rows):
        y1, y2 = sorted((to_y(o), to_y(c)))
        if y2 - y1 < 22: y2 = y1 + 22
        out.append(dict(x=CHART_L + j * SP, top=y1, bot=y2, hi=to_y(hi), lo=to_y(lo), up=c >= o, mid=(y1 + y2) / 2))
    return out
CANDLES = make_candles()

def curve_points():
    """smooth meandering line through the candle bodies (Catmull-Rom)"""
    P = [(c['x'], c['mid'] + (8 if j % 2 else -6)) for j, c in enumerate(CANDLES)]
    P = [(P[0][0] - SP * 0.9, P[0][1] + 30)] + P + [(P[-1][0] + SP * 0.9, P[-1][1] - 24)]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = map(np.array, (P[i - 1], P[i], P[i + 1], P[i + 2]))
        for s in np.linspace(0, 1, 14, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (-p0 + 3 * p1 - 3 * p2 + p3) * s ** 3))
    out.append(np.array(P[-2]))
    return np.array(out)
CURVE = curve_points()
NODE_IDX = [1, 3, 6, 9, 12]

def chart_dx(t):
    if t < 4.0: return -330 * f(ease_io((t - 1.25) / 1.15))
    return 0.0
def chart_dy(t): return 9 * wave(t, 1, 0.4)

def candle_alpha(j, t):
    jn = j / (NC - 1)
    if t < 4.0: return 1 - f(smooth((t - (1.30 + 0.55 * (1 - jn))) / 0.35))
    return f(smooth((t - (6.10 + 0.50 * jn)) / 0.35))

def chart_line_alpha(t):
    if t < 4.0: return 1 - f(smooth((t - 1.2) / 0.5))
    return f(smooth((t - 6.35) / 0.55))

def draw_chart(ctx, g, t):
    dx, dy = chart_dx(t), chart_dy(t)
    for j, c in enumerate(CANDLES):
        a = candle_alpha(j, t)
        if a < 0.003: continue
        x = c['x'] + dx
        # rise-in on return
        rise = 1.0
        if t > 4.0:
            rise = f(ease_out((t - (6.10 + 0.50 * j / (NC - 1))) / 0.45))
        top = c['bot'] - (c['bot'] - c['top']) * rise
        ctx.set_line_width(1.6); ctx.set_source_rgba(*rgba(MINT, 0.6 * a))
        ctx.move_to(x, lerp(c['bot'], c['hi'], rise) + dy); ctx.line_to(x, lerp(c['bot'], c['lo'], rise) + dy); ctx.stroke()
        bx, by, bw, bh = x - BW / 2, top + dy, BW, max(2.0, c['bot'] - top)
        k = 1.0 if c['up'] else 0.55
        gr = cairo.LinearGradient(bx, by, bx + bw, by + bh)
        gr.add_color_stop_rgba(0, *rgba(MINT_HI, 0.62 * a * k)); gr.add_color_stop_rgba(0.5, *rgba(GREEN, 0.30 * a * k)); gr.add_color_stop_rgba(1, *rgba(MINT, 0.48 * a * k))
        rrect(ctx, bx, by, bw, bh, 5); ctx.set_source(gr); ctx.fill_preserve()
        ctx.set_line_width(1.5); ctx.set_source_rgba(*rgba(MINT_HI, 0.85 * a)); ctx.stroke()
        ctx.set_line_width(2); ctx.set_source_rgba(1, 1, 1, 0.28 * a * k); ctx.move_to(bx + 5, by + 6); ctx.line_to(bx + 5, by + bh - 6); ctx.stroke()
        g.set_source_rgba(*rgba(MINT, (0.55 if c['up'] else 0.3) * a)); rrect(g, bx, by, bw, bh, 5); g.fill()
    la = chart_line_alpha(t)
    if la > 0.003:
        n = len(CURVE)
        upto = n if t < 4.0 else max(2, int(n * f(ease_io((t - 6.35) / 0.6))))
        P = CURVE[:upto] + np.array([dx, dy])
        for c_, w, col, al in ((ctx, 2.4, MINT_HI, 0.9), (g, 6, MINT, 0.8)):
            c_.set_line_width(w); c_.set_source_rgba(*rgba(col, al * la)); c_.move_to(*P[0])
            for p in P[1:]: c_.line_to(*p)
            c_.stroke()
        for j in NODE_IDX:
            idx = (j + 1) * 14 - 14
            if idx >= upto: continue
            px, py = CURVE[idx] + np.array([dx, dy])
            ctx.set_source_rgba(*rgba(MINT_HI, la)); ctx.arc(px, py, 5, 0, TAU); ctx.fill()
            g.set_source_rgba(*rgba(MINT, la)); g.arc(px, py, 12, 0, TAU); g.fill()
        # travelling pulse along the line
        if t < 1.3:
            u = f(ease_io((t - 0.05) / 1.15))
            idx = int(u * (n - 1)); px, py = CURVE[idx] + np.array([dx, dy])
            ctx.set_source_rgba(*rgba(MINT_HI, la * math.sin(math.pi * u))); ctx.arc(px, py, 6, 0, TAU); ctx.fill()
            g.set_source_rgba(*rgba(MINT_HI, la * math.sin(math.pi * u))); g.arc(px, py, 22, 0, TAU); g.fill()


# ============================================================ coin
COIN_R0, COIN_R1 = 212.0, 100.0
COIN_H = 18.0  # half thickness at full size

def rot(theta, phi, psi):
    cy_, sy_ = math.cos(theta), math.sin(theta)
    Ry = np.array([[cy_, 0, sy_], [0, 1, 0], [-sy_, 0, cy_]])
    cx_, sx_ = math.cos(phi), math.sin(phi)
    Rx = np.array([[1, 0, 0], [0, cx_, -sx_], [0, sx_, cx_]])
    cz, sz = math.cos(psi), math.sin(psi)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Rx @ Ry

WALLET_C = (CX + 10, CY + 14)
BADGE_C = (WALLET_C[0] - 80, WALLET_C[1] + 6)

def coin_state(t):
    """centre, radius, orientation angles, alpha"""
    bob = 10 * wave(t, 1, 1.0)
    home = (CX + 190, CY - 8 + bob)
    if t < 3.05:
        theta = lerp(0.95, 0.38, f(ease_out((t - 1.7) / 1.4)))
    elif t < 3.7:
        theta = lerp(0.38, math.pi, f(ease_io((t - 3.05) / 0.65)))
    else:
        theta = math.pi
    tilt = 1 - f(ease_io((t - 3.45) / 0.95))
    phi, psi = -0.32 * tilt, 0.20 * tilt
    m = f(ease_io((t - 3.70) / 0.80))
    bx, by = BADGE_C[0], BADGE_C[1] + wallet_bob(t)
    c = (lerp(home[0], bx, m), lerp(home[1], by, m))
    R = lerp(COIN_R0, COIN_R1, m)
    a = f(smooth((t - 1.85) / 0.65))
    return c, R, theta, phi, psi, a

def wallet_bob(t): return 8 * wave(t, 1, 2.2)

def face_matrix(M, c, z):
    return cairo.Matrix(xx=M[0, 0], yx=M[1, 0], xy=M[0, 1], yy=M[1, 1], x0=c[0] + M[0, 2] * z, y0=c[1] + M[1, 2] * z)

def btc_path(ctx, R):
    ctx.select_font_face('Inter', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(R * 1.05)
    xb, yb, w, h, _, _ = ctx.text_extents('B')
    ox, oy = -xb - w / 2 + R * 0.02, -yb - h / 2
    ctx.move_to(ox, oy); ctx.text_path('B')
    bar_w, ext = R * 0.075, R * 0.13
    for fx in (0.30, 0.56):
        bx = ox + xb + w * fx - bar_w / 2
        rrect(ctx, bx, oy + yb - ext, bar_w, ext + 2, bar_w / 3)
        rrect(ctx, bx, oy + yb + h - 2, bar_w, ext + 2, bar_w / 3)

def plus_path(ctx, R):
    L, Tk = R * 0.62, R * 0.15
    rrect(ctx, -L / 2, -Tk / 2, L, Tk, Tk / 2); rrect(ctx, -Tk / 2, -L / 2, Tk, L, Tk / 2)

def draw_face(ctx, g, M, c, z, R, alpha, kind, glyph_a=1.0):
    mat = face_matrix(M, c, z)
    det = mat.xx * mat.yy - mat.xy * mat.yx
    if abs(det) < 1e-3: return
    for cc in (ctx,):
        cc.save(); cc.transform(mat)
        base = cairo.LinearGradient(-R, -R, R, R)
        base.add_color_stop_rgba(0, *rgba(hexrgb('8DEBBE'), alpha)); base.add_color_stop_rgba(0.35, *rgba(hexrgb('2F9A6C'), alpha))
        base.add_color_stop_rgba(0.7, *rgba(hexrgb('17624A'), alpha)); base.add_color_stop_rgba(1, *rgba(hexrgb('4CBB8A'), alpha))
        cc.arc(0, 0, R, 0, TAU); cc.set_source(base); cc.fill()
        inner = cairo.RadialGradient(-R * 0.3, -R * 0.35, R * 0.05, 0, 0, R * 0.86)
        inner.add_color_stop_rgba(0, *rgba(hexrgb('2A8A63'), alpha)); inner.add_color_stop_rgba(1, *rgba(hexrgb('0F4A36'), alpha))
        cc.arc(0, 0, R * 0.85, 0, TAU); cc.set_source(inner); cc.fill()
        cc.set_line_width(max(1.0, R * 0.012)); cc.set_source_rgba(*rgba(MINT_HI, 0.9 * alpha)); cc.arc(0, 0, R * 0.995, 0, TAU); cc.stroke()
        cc.set_source_rgba(*rgba(MINT, 0.55 * alpha)); cc.arc(0, 0, R * 0.85, 0, TAU); cc.stroke()
        if kind == 'plus':
            cc.set_source_rgba(*rgba(MINT, 0.45 * alpha * glyph_a)); cc.arc(0, 0, R * 0.62, 0, TAU); cc.stroke()
        # glyph with embossed shadow
        if glyph_a > 0.01:
            cc.save(); cc.translate(R * 0.025, R * 0.03)
            (btc_path if kind == 'btc' else plus_path)(cc, R); cc.set_source_rgba(0, 0.08, 0.05, 0.45 * alpha * glyph_a); cc.fill(); cc.restore()
            (btc_path if kind == 'btc' else plus_path)(cc, R)
            gg = cairo.LinearGradient(-R * 0.5, -R * 0.5, R * 0.5, R * 0.5)
            gg.add_color_stop_rgba(0, *rgba(MINT_HI, alpha * glyph_a)); gg.add_color_stop_rgba(1, *rgba(hexrgb('7FDDAE'), alpha * glyph_a))
            cc.set_source(gg); cc.fill()
        # sheen
        sh = cairo.LinearGradient(-R, -R * 0.2, R, R * 0.2)
        sh.add_color_stop_rgba(0, 1, 1, 1, 0); sh.add_color_stop_rgba(0.45, 1, 1, 1, 0.13 * alpha); sh.add_color_stop_rgba(0.6, 1, 1, 1, 0)
        cc.arc(0, 0, R, 0, TAU); cc.set_source(sh); cc.fill()
        cc.restore()
    g.save(); g.transform(mat)
    g.set_line_width(R * 0.06); g.set_source_rgba(*rgba(MINT, 0.5 * alpha)); g.arc(0, 0, R * 0.97, 0, TAU); g.stroke()
    if glyph_a > 0.01:
        (btc_path if kind == 'btc' else plus_path)(g, R); g.set_source_rgba(*rgba(MINT, 0.55 * alpha * glyph_a)); g.fill()
    g.restore()

ORBIT = rot(0.0, 1.22, -0.30)

def orbit_alpha(t): return f(smooth((t - 2.15) / 0.5)) * (1 - f(smooth((t - 3.45) / 0.35)))

def draw_orbit(ctx, g, c, R, t, front):
    a = orbit_alpha(t)
    if a < 0.003: return
    Ro = R * 1.62
    angs = np.linspace(0, TAU, 240)
    P = ORBIT @ np.stack([Ro * np.cos(angs), Ro * np.sin(angs), np.zeros_like(angs)])
    sel = (P[2] >= 0) if front else (P[2] < 0)
    for c_, w, al in ((ctx, 1.6, 0.75), (g, 5, 0.6)):
        c_.set_line_width(w); c_.set_source_rgba(*rgba(MINT, al * a))
        started = False
        for i in range(len(angs)):
            x, y = c[0] + P[0, i], c[1] + P[1, i]
            if sel[i]:
                if not started: c_.move_to(x, y); started = True
                else: c_.line_to(x, y)
            else:
                if started: c_.stroke(); started = False
        if started: c_.stroke()
    for k, a0 in enumerate((0.4, 0.4 + math.pi * 1.1)):
        ang = a0 + 1.6 * t
        p = ORBIT @ np.array([Ro * math.cos(ang), Ro * math.sin(ang), 0])
        if (p[2] >= 0) != front: continue
        x, y = c[0] + p[0], c[1] + p[1]
        ctx.set_source_rgba(*rgba(MINT_HI, a)); ctx.arc(x, y, 6, 0, TAU); ctx.fill()
        g.set_source_rgba(*rgba(MINT, a)); g.arc(x, y, 16, 0, TAU); g.fill()

def draw_coin(ctx, g, t, alpha_mul=1.0):
    c, R, theta, phi, psi, a = coin_state(t)
    a *= alpha_mul
    if a < 0.003: return
    M = rot(theta, phi, psi)
    h = COIN_H * R / COIN_R0
    nz = M[2, 2]  # z of the front normal: >0 faces the viewer
    near, far = (h, -h) if nz >= 0 else (-h, h)
    # halo
    hg = cairo.RadialGradient(c[0], c[1], R * 0.4, c[0], c[1], R * 2.0)
    hg.add_color_stop_rgba(0, *rgba(GREEN, 0.20 * a)); hg.add_color_stop_rgba(1, *rgba(GREEN, 0))
    ctx.set_source(hg); ctx.arc(c[0], c[1], R * 2.0, 0, TAU); ctx.fill()
    draw_orbit(ctx, g, c, R, t, front=False)
    # edge: stack of discs from far face to near face
    steps = 16
    for i in range(steps + 1):
        z = lerp(far, near, i / steps)
        mat = face_matrix(M, c, z)
        if abs(mat.xx * mat.yy - mat.xy * mat.yx) < 1e-3: continue
        ctx.save(); ctx.transform(mat); ctx.arc(0, 0, R, 0, TAU); ctx.restore()
        sh = 0.55 + 0.45 * math.sin(math.pi * i / steps)
        ctx.set_source_rgba(0.10 + 0.20 * sh, 0.38 + 0.30 * sh, 0.27 + 0.18 * sh, a); ctx.fill()
    # reeded edge lines on the visible rim
    ctx.set_line_width(1.0)
    for k in range(64):
        ang = k / 64 * TAU
        p1 = M @ np.array([R * math.cos(ang), R * math.sin(ang), far]); p2 = M @ np.array([R * math.cos(ang), R * math.sin(ang), near])
        nrm = M @ np.array([math.cos(ang), math.sin(ang), 0])
        if nrm[2] <= 0.05: continue
        ctx.set_source_rgba(*rgba(MINT_HI, 0.18 * a * nrm[2])); ctx.move_to(c[0] + p1[0], c[1] + p1[1]); ctx.line_to(c[0] + p2[0], c[1] + p2[1]); ctx.stroke()
    kind = 'btc' if nz >= 0 else 'plus'
    draw_face(ctx, g, M, c, near, R, a, kind)
    draw_orbit(ctx, g, c, R, t, front=True)


# ============================================================ wallet
WB_W, WB_H, WB_R = 640.0, 420.0, 56.0

def wallet_alpha(t):
    return f(smooth((t - 3.80) / 0.55)) * (1 - f(smooth((t - 5.70) / 0.45)))

def draw_wallet(ctx, g, t):
    a = wallet_alpha(t)
    if a < 0.003: return 0.0
    grow = f(ease_out((t - 3.80) / 0.75))
    s = lerp(0.82, 1.0, grow) * (1 + 0.05 * f(smooth((t - 5.70) / 0.45)))
    wx, wy = WALLET_C[0], WALLET_C[1] + wallet_bob(t)
    for c_ in (ctx, g):
        c_.save(); c_.translate(BADGE_C[0], BADGE_C[1] + wallet_bob(t)); c_.scale(s, s); c_.translate(-BADGE_C[0], -(BADGE_C[1] + wallet_bob(t)))
    x0, y0 = wx - WB_W / 2, wy - WB_H / 2
    d = (26, -22)  # depth offset of the back panel
    # back panel
    rrect(ctx, x0 + d[0], y0 + d[1], WB_W, WB_H, WB_R)
    ctx.set_source_rgba(*rgba(MINT, 0.06 * a)); ctx.fill_preserve(); ctx.set_line_width(1.4); ctx.set_source_rgba(*rgba(MINT, 0.40 * a)); ctx.stroke()
    # thickness: faint stacked outlines between back and front
    for k in range(1, 6):
        fk = k / 6
        rrect(ctx, x0 + d[0] * (1 - fk), y0 + d[1] * (1 - fk), WB_W, WB_H, WB_R)
        ctx.set_source_rgba(*rgba(MINT, 0.06 * a)); ctx.set_line_width(1.0); ctx.stroke()
    # front body (glass)
    rrect(ctx, x0, y0, WB_W, WB_H, WB_R)
    bg_ = cairo.LinearGradient(x0, y0, x0 + WB_W, y0 + WB_H)
    bg_.add_color_stop_rgba(0, *rgba(MINT, 0.26 * a)); bg_.add_color_stop_rgba(0.5, *rgba(GREEN, 0.10 * a)); bg_.add_color_stop_rgba(1, *rgba(MINT, 0.18 * a))
    ctx.set_source(bg_); ctx.fill_preserve()
    eg = cairo.LinearGradient(x0, y0, x0 + WB_W, y0 + WB_H)
    eg.add_color_stop_rgba(0, *rgba(MINT_HI, 0.98 * a)); eg.add_color_stop_rgba(0.45, *rgba(MINT, 0.45 * a)); eg.add_color_stop_rgba(1, *rgba(MINT_HI, 0.75 * a))
    ctx.set_source(eg); ctx.set_line_width(2.6); ctx.stroke()
    rrect(ctx, x0 + 9, y0 + 9, WB_W - 18, WB_H - 18, WB_R - 9); ctx.set_source_rgba(*rgba(MINT_HI, 0.16 * a)); ctx.set_line_width(1.2); ctx.stroke()
    # depth edges joining front and back panels
    ctx.set_source_rgba(*rgba(MINT, 0.32 * a)); ctx.set_line_width(1.4)
    for (px, py) in ((x0 + WB_W - WB_R * 0.3, y0 + WB_R * 0.3 - 2), (x0 + WB_W, y0 + WB_H - WB_R)):
        ctx.move_to(px, py); ctx.line_to(px + d[0], py + d[1]); ctx.stroke()
    # glass sheen + sweep
    ctx.save(); rrect(ctx, x0, y0, WB_W, WB_H, WB_R); ctx.clip()
    sh = cairo.LinearGradient(x0, y0, x0 + WB_W * 0.7, y0 + WB_H)
    sh.add_color_stop_rgba(0, 1, 1, 1, 0.10 * a); sh.add_color_stop_rgba(0.35, 1, 1, 1, 0.0); ctx.set_source(sh); ctx.paint()
    sw = f(clamp01((t - 4.65) / 0.8))
    if 0 < sw < 1:
        sx = x0 - 200 + sw * (WB_W + 400)
        sg = cairo.LinearGradient(sx - 110, y0, sx + 110, y0 + 60)
        sg.add_color_stop_rgba(0, 1, 1, 1, 0); sg.add_color_stop_rgba(0.5, 1, 1, 1, 0.12 * a); sg.add_color_stop_rgba(1, 1, 1, 1, 0)
        ctx.set_source(sg); ctx.paint()
    ctx.restore()
    # strap + clasp
    sx0, sy0 = x0 + WB_W - 150, wy - 76
    rrect(ctx, sx0, sy0, 214, 152, 50)
    sg = cairo.LinearGradient(sx0, sy0, sx0 + 214, sy0 + 152)
    sg.add_color_stop_rgba(0, *rgba(MINT, 0.32 * a)); sg.add_color_stop_rgba(1, *rgba(GREEN, 0.14 * a))
    ctx.set_source(sg); ctx.fill_preserve(); ctx.set_source_rgba(*rgba(MINT_HI, 0.85 * a)); ctx.set_line_width(2.0); ctx.stroke()
    bx, by = sx0 + 160, wy
    bgc = cairo.RadialGradient(bx - 8, by - 9, 2, bx, by, 26)
    bgc.add_color_stop_rgba(0, *rgba(MINT_HI, a)); bgc.add_color_stop_rgba(1, *rgba(hexrgb('2F9A6C'), a))
    ctx.arc(bx, by, 25, 0, TAU); ctx.set_source(bgc); ctx.fill_preserve(); ctx.set_source_rgba(*rgba(MINT_HI, 0.9 * a)); ctx.set_line_width(1.5); ctx.stroke()
    # glow of the outlines
    g.set_line_width(5); g.set_source_rgba(*rgba(MINT, 0.33 * a)); rrect(g, x0, y0, WB_W, WB_H, WB_R); g.stroke()
    rrect(g, sx0, sy0, 214, 152, 50); g.stroke(); g.arc(bx, by, 25, 0, TAU); g.fill()
    for c_ in (ctx, g): c_.restore()
    return a


# ============================================================ particles
N1 = 1500
def sample_candles(n):
    wts = np.array([(c['bot'] - c['top']) * BW * 0.1 + (c['lo'] - c['hi']) * 0.5 + 8 for c in CANDLES])
    cnt = np.floor(wts / wts.sum() * n).astype(int); cnt[np.argmax(cnt)] += n - cnt.sum()
    pts, own = [], []
    for j, (c, k) in enumerate(zip(CANDLES, cnt)):
        for _ in range(k):
            r_ = rng.random()
            if r_ < 0.2: x, y = c['x'] + rng.normal(0, 0.5), rng.uniform(c['hi'], c['lo'])
            else: x, y = rng.uniform(c['x'] - BW / 2, c['x'] + BW / 2), rng.uniform(c['top'], c['bot'])
            pts.append((x, y)); own.append(j)
    return np.array(pts), np.array(own)

P1, OWN1 = sample_candles(N1)
JN1 = OWN1 / (NC - 1)
S1 = 1.30 + 0.55 * (1 - JN1) + rng.uniform(0, 0.28, N1)
D1 = rng.uniform(0.55, 0.85, N1)
ANG1 = rng.uniform(0, TAU, N1); RAD1 = np.sqrt(rng.uniform(0.0, 1.0, N1))
ARCH1 = rng.uniform(40, 190, N1) * rng.choice([-1, 1], N1, p=[0.3, 0.7])
SZ1 = rng.uniform(1.0, 2.5, N1); BR1 = rng.uniform(0.55, 1.0, N1)

def stream_into_coin(t):
    dx_dep = np.array([chart_dx(s) for s in S1])
    dy_dep = np.array([chart_dy(s) for s in S1])
    A = P1 + np.stack([dx_dep, dy_dep], 1)
    c, R, theta, phi, psi, _ = coin_state(min(t, 3.6))
    M = rot(theta, phi, psi)
    tgt = (M[:2, :2] @ np.stack([RAD1 * R * 0.95 * np.cos(ANG1), RAD1 * R * 0.95 * np.sin(ANG1)])).T + np.array(c)
    u = f(1) * ease_io((t - S1) / D1)
    Cp = (A + tgt) / 2 + np.stack([np.zeros(N1), -ARCH1], 1)
    uu = u[:, None]
    pos = (1 - uu) ** 2 * A + 2 * (1 - uu) * uu * Cp + uu ** 2 * tgt
    alpha = smooth((t - (S1 - 0.05)) / 0.15) * (1 - smooth((t - (S1 + D1 - 0.08)) / 0.14))
    return pos, alpha * BR1, (u > 0) & (u < 1)

# wallet -> chart
N2 = 1300
def sample_wallet(n):
    pts = []
    x0, y0 = WALLET_C[0] - WB_W / 2, WALLET_C[1] - WB_H / 2
    for _ in range(n):
        r_ = rng.random()
        if r_ < 0.55:
            s = rng.uniform(0, 2 * (WB_W + WB_H))
            if s < WB_W: pts.append((x0 + s, y0))
            elif s < WB_W + WB_H: pts.append((x0 + WB_W, y0 + s - WB_W))
            elif s < 2 * WB_W + WB_H: pts.append((x0 + WB_W - (s - WB_W - WB_H), y0 + WB_H))
            else: pts.append((x0, y0 + WB_H - (s - 2 * WB_W - WB_H)))
        elif r_ < 0.8:
            a_ = rng.uniform(0, TAU); rr = rng.uniform(0.6, 1.0) * COIN_R1; pts.append((BADGE_C[0] + rr * math.cos(a_), BADGE_C[1] + rr * math.sin(a_)))
        else:
            pts.append((rng.uniform(x0 + 30, x0 + WB_W - 30), rng.uniform(y0 + 30, y0 + WB_H - 30)))
    return np.array(pts)

P2T, OWN2 = sample_candles(N2)
order = np.argsort(P2T[:, 0] + rng.normal(0, 6, N2)); P2T, OWN2 = P2T[order], OWN2[order]
P2S = sample_wallet(N2); P2S = P2S[np.argsort(P2S[:, 0] + rng.normal(0, 40, N2))]
JN2 = OWN2 / (NC - 1)
S2 = 5.62 + 0.40 * JN2 + rng.uniform(0, 0.12, N2)
D2 = rng.uniform(0.55, 0.70, N2)
SW2 = rng.normal(0, 80, N2)
SZ2 = rng.uniform(1.0, 2.4, N2); BR2 = rng.uniform(0.55, 1.0, N2)

def stream_back_to_chart(t):
    A = P2S + np.array([0, 0])
    B = P2T + np.array([0, chart_dy(t)])
    d = B - A; L = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
    perp = np.concatenate([-d[:, 1:2], d[:, 0:1]], 1) / L
    Cp = (A + B) / 2 + perp * SW2[:, None] + np.array([0, -50])
    u = ease_io((t - S2) / D2); uu = u[:, None]
    pos = (1 - uu) ** 2 * A + 2 * (1 - uu) * uu * Cp + uu ** 2 * B
    alpha = smooth((t - (S2 - 0.04)) / 0.12) * (1 - smooth((t - (S2 + D2 - 0.05)) / 0.12))
    return pos, alpha * BR2, (u > 0) & (u < 1)

# incoming stream into the wallet while it is on screen
N3 = 260
PH3 = rng.uniform(0, 1, N3); LANE3 = rng.normal(0, 1, N3); SZ3 = rng.uniform(0.8, 2.0, N3)
def stream_into_wallet(t):
    env = f(smooth((t - 4.25) / 0.35)) * (1 - f(smooth((t - 5.45) / 0.30)))
    if env <= 0: return None
    p = (PH3 + (t - 4.0) * 0.55) % 1.0
    sx, sy = CX - 1000, CY + 60
    ex, ey = BADGE_C[0], BADGE_C[1] + wallet_bob(t)
    cx_, cy_ = (sx + ex) / 2, CY - 140
    x = (1 - p) ** 2 * sx + 2 * (1 - p) * p * cx_ + p ** 2 * ex
    y = (1 - p) ** 2 * sy + 2 * (1 - p) * p * cy_ + p ** 2 * ey + LANE3 * 26 * (1 - p)
    a = env * np.sin(np.pi * p) ** 0.7 * (1 - smooth((p - 0.82) / 0.18))
    return np.stack([x, y], 1), a, p


# ============================================================ dust
DN = 160
DUST = dict(x=rng.uniform(0, W, DN), y=rng.uniform(0, H, DN), rad=rng.uniform(8, 40, DN), ph=rng.uniform(0, TAU, DN),
            k=rng.choice([1, -1], DN), tw=rng.choice([1, 2, 3], DN), tph=rng.uniform(0, TAU, DN), z=rng.uniform(0, 1, DN))
def draw_dust(ctx, t):
    d = DUST; ang = TAU * t / T * d['k'] + d['ph']
    xs = d['x'] + d['rad'] * np.cos(ang); ys = d['y'] + d['rad'] * 0.6 * np.sin(ang)
    tw = 0.55 + 0.45 * np.sin(TAU * d['tw'] * t / T + d['tph'])
    for x, y, z, w_ in zip(xs, ys, d['z'], tw):
        ctx.set_source_rgba(*rgba(MINT, (0.05 + 0.20 * z) * w_)); ctx.arc(x, y, 0.5 + 1.2 * z, 0, TAU); ctx.fill()


def draw_particles(ctx, g, pos, prev, alpha, moving, size):
    vis = alpha > 0.01
    for (x, y), (px, py), a, s, mv in zip(pos[vis], prev[vis], alpha[vis], size[vis], moving[vis]):
        jump = abs(x - px) + abs(y - py)
        if mv and 2.0 < jump < 90:
            ctx.set_line_width(s * 1.3); ctx.set_source_rgba(*rgba(MINT_HI, a * 0.9)); ctx.move_to(px, py); ctx.line_to(x, y); ctx.stroke()
        else:
            ctx.set_source_rgba(*rgba(MINT_HI, a)); ctx.arc(x, y, s, 0, TAU); ctx.fill()
        g.set_source_rgba(*rgba(MINT, a * 0.55)); g.arc(x, y, s * 2.4, 0, TAU); g.fill()


# ============================================================ frame
SURF = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
GSURF = cairo.ImageSurface(cairo.FORMAT_ARGB32, W // 4, H // 4)

def render(t):
    t = t % T
    arr = np.ndarray((H, W, 4), np.uint8, buffer=SURF.get_data())
    arr[:, :, :3] = 0 if SUBJECT_ONLY else background(t); arr[:, :, 3] = 255; SURF.mark_dirty()
    garr = np.ndarray((H // 4, W // 4, 4), np.uint8, buffer=GSURF.get_data()); garr[:] = 0; GSURF.mark_dirty()
    ctx = cairo.Context(SURF); g = cairo.Context(GSURF); g.scale(0.25, 0.25)
    for c_ in (ctx, g): c_.set_line_cap(cairo.LINE_CAP_ROUND); c_.set_line_join(cairo.LINE_JOIN_ROUND)
    camx, camy = cam(t)
    # soft volumetric glow behind the subject
    vg = cairo.RadialGradient(CX, CY, 40, CX, CY, 620)
    vg.add_color_stop_rgba(0, *rgba(hexrgb('1F6E50'), (0.16 if SUBJECT_ONLY else 0.30) + 0.05 * wave(t, 1, -1.0))); vg.add_color_stop_rgba(1, *rgba(hexrgb('1F6E50'), 0))
    ctx.set_source(vg); ctx.paint()
    # near stars (twinkle, parallax 0.8)
    ns = NSTAR if not SUBJECT_ONLY else dict(x=[], y=[], s=[], tw=[], ph=[])
    for x, y, sz, tw, ph in zip(ns['x'], ns['y'], ns['s'], ns['tw'], ns['ph']):
        a = 0.35 + 0.5 * (0.5 + 0.5 * math.sin(TAU * tw * t / T + ph))
        ctx.set_source_rgba(0.9, 1.0, 0.94, a); ctx.arc((x + camx * 0.8) % W, (y + camy * 0.8) % H, sz * 0.7, 0, TAU); ctx.fill()
    for i, (fx, fy) in enumerate([] if SUBJECT_ONLY else FLARES):
        x, y = fx * W + camx * 0.8, fy * H + camy * 0.8
        a = 0.55 + 0.35 * math.sin(TAU * (i % 3 + 1) * t / T + i)
        ctx.set_line_width(1.0)
        for (dx_, dy_, L) in ((1, 0, 16), (0, 1, 16)):
            gr = cairo.LinearGradient(x - dx_ * L, y - dy_ * L, x + dx_ * L, y + dy_ * L)
            gr.add_color_stop_rgba(0, 1, 1, 1, 0); gr.add_color_stop_rgba(0.5, 0.9, 1, 0.94, a); gr.add_color_stop_rgba(1, 1, 1, 1, 0)
            ctx.set_source(gr); ctx.move_to(x - dx_ * L, y - dy_ * L); ctx.line_to(x + dx_ * L, y + dy_ * L); ctx.stroke()
        ctx.set_source_rgba(1, 1, 1, a); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill()
        g.set_source_rgba(*rgba(MINT, 0.6 * a)); g.arc(x, y, 7, 0, TAU); g.fill()
    # distant asteroids behind the subject
    for (fx, fy, sz, dep, sd), poly in zip([] if SUBJECT_ONLY else ROCKS, ROCK_SHAPES):
        if dep > 1: continue
        ang = sd + 0.25 * wave(t, 1, sd)
        draw_rock(ctx, poly, fx * W + camx * dep, fy * H + camy * dep + 6 * wave(t, 1, sd * 2), ang, 0.9)
    if not SUBJECT_ONLY: draw_dust(ctx, t)
    draw_chart(ctx, g, t)

    # wallet sits behind the coin badge
    if 3.7 < t < 6.3:
        draw_wallet(ctx, g, t)
    if 1.7 < t < 6.3:
        mul = 1.0 if t < 5.6 else 1 - f(smooth((t - 5.70) / 0.45))
        draw_coin(ctx, g, t, mul)

    if 1.2 < t < 3.4:
        pos, a, mv = stream_into_coin(t); prev, _, _ = stream_into_coin(t - 1 / 50)
        draw_particles(ctx, g, pos, prev, a, mv, SZ1)
    s3 = stream_into_wallet(t)
    if s3 is not None:
        pos, a, p = s3; sp = stream_into_wallet(t - 1 / 50); prev = sp[0] if sp is not None else pos
        draw_particles(ctx, g, pos, prev, a, np.ones(N3, bool), SZ3)
    if t > 5.5:
        pos, a, mv = stream_back_to_chart(t); prev, _, _ = stream_back_to_chart(t - 1 / 50)
        draw_particles(ctx, g, pos, prev, a, mv, SZ2)

    SURF.flush(); GSURF.flush()
    frame = arr[:, :, :3].copy()
    # foreground asteroids with depth-of-field blur
    fg = cairo.ImageSurface(cairo.FORMAT_ARGB32, W // 2, H // 2); fc = cairo.Context(fg); fc.scale(0.5, 0.5)
    for (fx, fy, sz, dep, sd), poly in zip([] if SUBJECT_ONLY else ROCKS, ROCK_SHAPES):
        if dep <= 1: continue
        ang = sd + 0.18 * wave(t, 1, sd)
        draw_rock(fc, poly, fx * W + camx * dep, fy * H + camy * dep + 10 * wave(t, 1, sd), ang, 1.0)
    fg.flush()
    fa = np.ndarray((H // 2, W // 2, 4), np.uint8, buffer=fg.get_data())
    fa = cv2.GaussianBlur(fa, (0, 0), 3.0)
    fa = cv2.resize(fa, (W, H), interpolation=cv2.INTER_LINEAR)
    inv = cv2.cvtColor(255 - fa[:, :, 3], cv2.COLOR_GRAY2BGR)
    frame = cv2.add(cv2.multiply(frame, inv, scale=1 / 255), fa[:, :, :3])
    gl = garr[:, :, :3]
    glow = cv2.addWeighted(cv2.GaussianBlur(gl, (0, 0), 2.5), 0.9, cv2.GaussianBlur(gl, (0, 0), 9), 1.1, 0)
    return cv2.add(frame, cv2.resize(glow, (W, H), interpolation=cv2.INTER_LINEAR))


if __name__ == '__main__':
    if sys.argv[1] == 'stills':
        os.makedirs('stills2', exist_ok=True)
        for ts in sys.argv[2].split(','):
            cv2.imwrite(f'stills2/t{float(ts):.2f}.png', render(float(ts)))
        print('stills done')
    else:
        out = sys.argv[2]; tmp = out + '.part.mkv'
        p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv444p', tmp], stdin=subprocess.PIPE)
        for i in range(int(round(T * FPS))):
            p.stdin.write(render(i / FPS).tobytes())
        p.stdin.close()
        if p.wait() == 0: os.replace(tmp, out); print('video done')
