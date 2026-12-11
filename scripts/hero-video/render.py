"""My Block Trade hero loop: candles -> particles -> rotating coin -> earnings dashboard -> back to candles.
7 s seamless loop, 1920x1080, 30 fps. No text, logos, amounts, percentages or arrows.

usage:
  python3 render.py stills 0,1.6,2.9,4.0,5.2,6.2   -> PNG stills in ./stills
  python3 render.py video master.mkv               -> lossless-ish master for encoding
"""
import math
import subprocess
import sys
import os

import cairocffi as cairo
import cv2
import numpy as np

W, H, FPS, T = 1920, 1080, 30, 7.0
CX, CY = W / 2, H / 2
TAU = math.tau

# palette (RGB 0..1)
def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

BG = hexrgb('0B2F24')
MINT = hexrgb('9BF0C4')
MINT_HI = hexrgb('D8FFEA')
GREEN = hexrgb('3FBF84')
DEEP = hexrgb('145A41')
DEEPER = hexrgb('0E4232')

rng = np.random.default_rng(11)


# ---------------------------------------------------------------- easing
def clamp01(x):
    return np.clip(x, 0.0, 1.0)

def smooth(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)

def ease_io(x):
    x = clamp01(x)
    return np.where(x < 0.5, 4 * x ** 3, 1 - (-2 * x + 2) ** 3 / 2)

def ease_out(x):
    x = clamp01(x)
    return 1 - (1 - x) ** 3

def lerp(a, b, m):
    return a + (b - a) * m

def wave(t, k=1, ph=0.0):
    return math.sin(TAU * k * t / T + ph)


# ---------------------------------------------------------------- static background
def make_background():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((xx - CX) / 1.15) ** 2 + (yy - CY) ** 2)
    g = np.exp(-(r / 560.0) ** 2)  # central lighter-green glow, falls to ~0 well before the edges
    base = np.array(BG[::-1], np.float32) * 255  # BGR
    glow_col = np.array(hexrgb('1F6E50')[::-1], np.float32) * 255
    bg0 = base + (glow_col - base) * (g[..., None] * 0.82)
    delta = (glow_col - base) * (g[..., None] * 0.18)
    return np.clip(bg0, 0, 255).astype(np.uint8), np.clip(delta, 0, 255).astype(np.uint8)

BG0, BG_DELTA = make_background()


# ---------------------------------------------------------------- candles
N_CANDLES = 15
SPACING = 54
BODY_W = 26
CHART_LEFT = CX - (N_CANDLES - 1) * SPACING / 2

def make_candles():
    r = np.random.default_rng(23)
    closes = [0, 2.6, 1.3, 4.6, 3.1, 6.3, 5.0, 3.9, 7.4, 9.9, 8.3, 11.7, 13.8, 12.5, 15.6]
    rows = []
    prev = -1.4
    for c in closes:
        o = prev
        hi = max(o, c) + abs(r.normal(0, 0.9)) + 0.35
        lo = min(o, c) - abs(r.normal(0, 0.9)) - 0.35
        rows.append((o, c, hi, lo))
        prev = c
    arr = np.array(rows)
    mn, mx = arr[:, 3].min(), arr[:, 2].max()
    top, bot = CY - 200, CY + 190
    to_y = lambda v: bot - (v - mn) / (mx - mn) * (bot - top)
    candles = []
    for j, (o, c, hi, lo) in enumerate(rows):
        x = CHART_LEFT + j * SPACING
        y1, y2 = sorted((to_y(o), to_y(c)))
        if y2 - y1 < 12:
            y2 = y1 + 12
        candles.append(dict(x=x, top=y1, bot=y2, hi=to_y(hi), lo=to_y(lo), up=c >= o))
    return candles

CANDLES = make_candles()


def candle_offset(t):
    return 0.0, 10.0 * wave(t, 1, 0.3)


# ---------------------------------------------------------------- particle sets
N = 1500

def sample_chart():
    weights = []
    for c in CANDLES:
        weights.append((c['bot'] - c['top']) * BODY_W * 0.12 + (c['lo'] - c['hi']) * 0.6 + 6)
    weights = np.array(weights)
    counts = np.floor(weights / weights.sum() * N).astype(int)
    counts[np.argmax(counts)] += N - counts.sum()
    pts, owner = [], []
    for j, (c, k) in enumerate(zip(CANDLES, counts)):
        for _ in range(k):
            roll = rng.random()
            if roll < 0.18:  # wick
                x = c['x'] + rng.normal(0, 0.4)
                y = rng.uniform(c['hi'], c['lo'])
            elif roll < 0.62:  # body outline
                per = 2 * (BODY_W + (c['bot'] - c['top']))
                s = rng.uniform(0, per)
                bw, bh = BODY_W, c['bot'] - c['top']
                if s < bw: x, y = c['x'] - bw / 2 + s, c['top']
                elif s < bw + bh: x, y = c['x'] + bw / 2, c['top'] + s - bw
                elif s < 2 * bw + bh: x, y = c['x'] + bw / 2 - (s - bw - bh), c['bot']
                else: x, y = c['x'] - bw / 2, c['bot'] - (s - 2 * bw - bh)
            else:  # body fill
                x = rng.uniform(c['x'] - BODY_W / 2, c['x'] + BODY_W / 2)
                y = rng.uniform(c['top'], c['bot'])
            pts.append((x, y))
            owner.append(j)
    return np.array(pts), np.array(owner)


COIN_R = 205.0
COIN_TH = 30.0

def cube_segments(s):
    # isometric cube: hexagon outline + inner "Y"
    ang = [-90, -30, 30, 90, 150, 210]
    P = [(s * math.cos(math.radians(a)), s * math.sin(math.radians(a))) for a in ang]
    segs = [(P[i], P[(i + 1) % 6]) for i in range(6)]
    segs += [((0, 0), P[5]), ((0, 0), P[1]), ((0, 0), P[3])]
    return segs

CUBE = cube_segments(0.40 * COIN_R)

def sample_coin():
    pts = []
    for _ in range(N):
        roll = rng.random()
        if roll < 0.38:  # outer rim ring on the front face
            r = rng.uniform(0.88, 1.0) * COIN_R; a = rng.uniform(0, TAU)
            pts.append((r * math.cos(a), r * math.sin(a), COIN_TH / 2))
        elif roll < 0.50:  # reeded edge
            a = rng.uniform(0, TAU)
            pts.append((COIN_R * math.cos(a), COIN_R * math.sin(a), rng.uniform(-COIN_TH / 2, COIN_TH / 2)))
        elif roll < 0.66:  # inner ring
            r = rng.normal(0.72, 0.008) * COIN_R; a = rng.uniform(0, TAU)
            pts.append((r * math.cos(a), r * math.sin(a), COIN_TH / 2))
        else:  # cube motif
            (x1, y1), (x2, y2) = CUBE[rng.integers(len(CUBE))]
            u = rng.random()
            pts.append((x1 + (x2 - x1) * u + rng.normal(0, 0.8), y1 + (y2 - y1) * u + rng.normal(0, 0.8), COIN_TH / 2))
    return np.array(pts)


CARD_W, CARD_H, CARD_R = 700.0, 430.0, 30.0

def card_box(cx=CX, cy=CY):
    return cx - CARD_W / 2, cy - CARD_H / 2, cx + CARD_W / 2, cy + CARD_H / 2

def area_curve(x0, y0, x1, y1, n=200):
    """smooth gently rising balance curve inside the chart region (no arrowhead)"""
    xs = np.linspace(0, 1, n)
    base = 0.18 + 0.55 * (xs ** 1.25)
    wob = 0.07 * np.sin(xs * 9.0 + 0.6) + 0.04 * np.sin(xs * 17.0 + 1.3)
    v = np.clip(base + wob * (0.6 + 0.4 * xs), 0.05, 0.92)
    X = x0 + xs * (x1 - x0)
    Y = y1 - v * (y1 - y0)
    return X, Y

def card_layout():
    x0, y0, x1, y1 = card_box()
    ax0, ay0, ax1, ay1 = x0 + 34, y0 + 170, x1 - 34, y1 - 34
    return dict(x0=x0, y0=y0, x1=x1, y1=y1, area=(ax0, ay0, ax1, ay1))

LAYOUT = card_layout()
AREA_X, AREA_Y = area_curve(*LAYOUT['area'])

def rrect_perimeter_points(x0, y0, x1, y1, r, k):
    out = []
    w, h = x1 - x0, y1 - y0
    straight = 2 * (w - 2 * r) + 2 * (h - 2 * r)
    arc = TAU * r
    total = straight + arc
    for s in rng.uniform(0, total, k):
        if s < w - 2 * r: out.append((x0 + r + s, y0)); continue
        s -= w - 2 * r
        if s < arc / 4: a = -math.pi / 2 + s / r; out.append((x1 - r + r * math.cos(a), y0 + r + r * math.sin(a))); continue
        s -= arc / 4
        if s < h - 2 * r: out.append((x1, y0 + r + s)); continue
        s -= h - 2 * r
        if s < arc / 4: a = s / r; out.append((x1 - r + r * math.cos(a), y1 - r + r * math.sin(a))); continue
        s -= arc / 4
        if s < w - 2 * r: out.append((x1 - r - s, y1)); continue
        s -= w - 2 * r
        if s < arc / 4: a = math.pi / 2 + s / r; out.append((x0 + r + r * math.cos(a), y1 - r + r * math.sin(a))); continue
        s -= arc / 4
        if s < h - 2 * r: out.append((x0, y1 - r - s)); continue
        s -= h - 2 * r
        a = math.pi + s / r; out.append((x0 + r + r * math.cos(a), y0 + r + r * math.sin(a)))
    return out

def header_shapes():
    L = LAYOUT
    x0, y0 = L['x0'], L['y0']
    return [
        ('circle', x0 + 52, y0 + 56, 18),
        ('pill', x0 + 84, y0 + 44, 130, 9, 0.55),
        ('pill', x0 + 84, y0 + 62, 82, 7, 0.28),
        ('pill', x0 + 34, y0 + 106, 250, 26, 0.85),   # the "balance" placeholder
        ('pill', x0 + 300, y0 + 112, 64, 14, 0.40),
        ('toggle', L['x1'] - 34 - 96, y0 + 40, 96, 30),
    ]

def sample_dashboard():
    L = LAYOUT
    pts = []
    k_per = int(N * 0.26)
    pts += rrect_perimeter_points(L['x0'], L['y0'], L['x1'], L['y1'], CARD_R, k_per)
    k_curve = int(N * 0.30)
    idx = rng.integers(0, len(AREA_X), k_curve)
    pts += [(AREA_X[i] + rng.normal(0, 0.7), AREA_Y[i] + rng.normal(0, 0.7)) for i in idx]
    k_fill = int(N * 0.26)
    ax0, ay0, ax1, ay1 = L['area']
    while k_fill > 0:
        i = rng.integers(0, len(AREA_X))
        y = rng.uniform(AREA_Y[i], ay1)
        if rng.random() < 1 - (y - AREA_Y[i]) / (ay1 - AREA_Y[i] + 1e-6) * 0.8:
            pts.append((AREA_X[i], y)); k_fill -= 1
    shapes = header_shapes()
    while len(pts) < N:
        s = shapes[rng.integers(0, len(shapes))]
        if s[0] == 'circle':
            a = rng.uniform(0, TAU); pts.append((s[1] + s[3] * math.cos(a), s[2] + s[3] * math.sin(a)))
        else:
            pts.append((rng.uniform(s[1], s[1] + s[3]), rng.uniform(s[2], s[2] + s[4])))
    return np.array(pts[:N])


CHART_PTS, OWNER = sample_chart()
order_chart = np.argsort(CHART_PTS[:, 0] + rng.normal(0, 3, N))
CHART_PTS, OWNER = CHART_PTS[order_chart], OWNER[order_chart]
COIN_PTS = sample_coin()
COIN_PTS = COIN_PTS[np.argsort(COIN_PTS[:, 0] + rng.normal(0, 45, N))]
DASH_PTS = sample_dashboard()
DASH_PTS = DASH_PTS[np.argsort(DASH_PTS[:, 0] + rng.normal(0, 25, N))]
JN = OWNER / (N_CANDLES - 1)  # 0..1 left to right

# per-particle timing and look
A_START = 1.15 + 0.35 * JN + rng.uniform(0, 0.10, N)
A_DUR = rng.uniform(0.80, 1.00, N)
B_START = 5.55 + 0.35 * JN + rng.uniform(0, 0.08, N)
B_DUR = rng.uniform(0.70, 0.85, N)
SWIRL_A = rng.normal(0, 110, N)
SWIRL_B = rng.normal(0, 70, N)
P_SIZE = rng.uniform(1.0, 2.4, N)
P_BRIGHT = rng.uniform(0.55, 1.0, N)


# ---------------------------------------------------------------- coin motion
def coin_theta(t):
    if t < 1.5:
        return -2.5 * math.pi
    if t < 3.55:
        u = float(clamp01((t - 1.5) / 2.05))
        return -2.5 * math.pi * (1 - (1 - math.cos(math.pi * u)) / 2)
    return 0.0

def coin_center(t):
    return CX + 6 * wave(t, 1, 1.2), CY + 8 * wave(t, 1, 0.3)

def project_coin(P, t):
    th = coin_theta(t)
    cx, cy = coin_center(t)
    c, s = math.cos(th), math.sin(th)
    x = P[:, 0] * c + P[:, 2] * s
    y = P[:, 1]
    return np.stack([cx + x, cy + y], 1)


# ---------------------------------------------------------------- particle positions
def bezier(A, B, swirl, u):
    d = B - A
    L = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
    perp = np.concatenate([-d[:, 1:2], d[:, 0:1]], 1) / L
    C = (A + B) / 2 + perp * swirl[:, None] + np.array([0, -40])
    u = u[:, None]
    return (1 - u) ** 2 * A + 2 * (1 - u) * u * C + u ** 2 * B

def particles(t):
    """returns (positions Nx2, alpha N) for the morph particles at time t"""
    cdx, cdy = candle_offset(t)
    chart = CHART_PTS + np.array([cdx, cdy])
    if t < 4.0:
        coin = project_coin(COIN_PTS, t)
        u = ease_io((t - A_START) / A_DUR)
        pos = bezier(chart, coin, SWIRL_A, u)
        a_in = smooth((t - (A_START - 0.05)) / 0.17)
        a_out = 1 - smooth((t - 2.50) / 0.30)
        alpha = a_in * a_out
        moving = (u > 0) & (u < 1)
    else:
        u = ease_io((t - B_START) / B_DUR)
        pos = bezier(DASH_PTS, chart, SWIRL_B, u)
        a_in = smooth((t - (B_START - 0.05)) / 0.15)
        a_out = 1 - smooth((t - (B_START + B_DUR - 0.05)) / 0.17)
        alpha = a_in * a_out
        moving = (u > 0) & (u < 1)
    return pos, alpha, moving


# ---------------------------------------------------------------- atmosphere
DUST_N = 170
DUST = dict(
    x=rng.uniform(0, W, DUST_N), y=rng.uniform(0, H, DUST_N),
    rad=rng.uniform(8, 46, DUST_N), ph=rng.uniform(0, TAU, DUST_N),
    k=rng.choice([1, -1], DUST_N), tw=rng.choice([1, 2, 3], DUST_N), tph=rng.uniform(0, TAU, DUST_N),
    depth=rng.uniform(0, 1, DUST_N),
)
BOKEH_N = 7
BOKEH = dict(
    x=rng.uniform(W * 0.1, W * 0.9, BOKEH_N), y=rng.uniform(H * 0.1, H * 0.9, BOKEH_N),
    r=rng.uniform(70, 230, BOKEH_N), orb=rng.uniform(30, 90, BOKEH_N), ph=rng.uniform(0, TAU, BOKEH_N),
    a=rng.uniform(0.018, 0.035, BOKEH_N),
)


# ---------------------------------------------------------------- drawing helpers
def rrect(ctx, x, y, w, h, r):
    r = max(0.0, min(r, w / 2, h / 2))
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    ctx.close_path()

def rgba(c, a):
    return (c[0], c[1], c[2], a)


def draw_candles(ctx, gctx, t):
    dx, dy = candle_offset(t)
    for j, c in enumerate(CANDLES):
        jn = j / (N_CANDLES - 1)
        if t < 4.0:
            a = 1 - float(smooth((t - (1.15 + 0.35 * jn)) / 0.25))
        else:
            a = float(smooth((t - (6.30 + 0.35 * jn)) / 0.30))
        if a <= 0.002:
            continue
        x = c['x'] + dx
        # wick
        ctx.set_line_width(1.6)
        ctx.set_source_rgba(*rgba(MINT, 0.55 * a))
        ctx.move_to(x, c['hi'] + dy); ctx.line_to(x, c['lo'] + dy); ctx.stroke()
        bx, by, bw, bh = x - BODY_W / 2, c['top'] + dy, BODY_W, c['bot'] - c['top']
        if c['up']:
            g = cairo.LinearGradient(0, by, 0, by + bh)
            g.add_color_stop_rgba(0, *rgba(MINT_HI, 0.95 * a))
            g.add_color_stop_rgba(1, *rgba(GREEN, 0.85 * a))
            rrect(ctx, bx, by, bw, bh, 3); ctx.set_source(g); ctx.fill()
            for gc, s in ((gctx, 1.0),):
                gc.set_source_rgba(*rgba(MINT, 0.55 * a * s)); rrect(gc, bx, by, bw, bh, 3); gc.fill()
        else:
            rrect(ctx, bx + 0.75, by + 0.75, bw - 1.5, bh - 1.5, 3)
            ctx.set_source_rgba(*rgba(DEEPER, 0.65 * a)); ctx.fill_preserve()
            ctx.set_source_rgba(*rgba(MINT, 0.75 * a)); ctx.set_line_width(1.5); ctx.stroke()
            gctx.set_source_rgba(*rgba(MINT, 0.22 * a)); rrect(gctx, bx, by, bw, bh, 3); gctx.fill()
    # faint guides under the chart
    ga = 1 - float(smooth((t - 1.2) / 0.5)) if t < 4.0 else float(smooth((t - 6.2) / 0.6))
    if ga > 0.002:
        for k, yy in enumerate((CY - 120, CY, CY + 120)):
            ctx.set_source_rgba(*rgba(MINT, 0.045 * ga))
            ctx.set_line_width(1)
            ctx.set_dash([2, 7])
            ctx.move_to(CHART_LEFT - 70 + dx, yy + dy); ctx.line_to(CHART_LEFT + (N_CANDLES - 1) * SPACING + 70 + dx, yy + dy); ctx.stroke()
        ctx.set_dash([])


def draw_coin(ctx, gctx, t, alpha, detail):
    th = coin_theta(t)
    cx, cy = coin_center(t)
    c, s = math.cos(th), math.sin(th)
    sx = abs(c)
    R = COIN_R
    front_off = (COIN_TH / 2) * s * (1 if c >= 0 else -1)

    # halo behind the coin
    hg = cairo.RadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.9)
    hg.add_color_stop_rgba(0, *rgba(GREEN, 0.22 * alpha))
    hg.add_color_stop_rgba(1, *rgba(GREEN, 0.0))
    ctx.set_source(hg); ctx.arc(cx, cy, R * 1.9, 0, TAU); ctx.fill()

    # edge (extruded stack of ellipses from back face to front face)
    steps = 14
    for i in range(steps + 1):
        f = i / steps
        ox = cx + lerp(-front_off, front_off, f)
        shade = 0.55 + 0.45 * math.sin(f * math.pi)
        ctx.save(); ctx.translate(ox, cy); ctx.scale(max(sx, 0.003), 1)
        ctx.arc(0, 0, R, 0, TAU); ctx.restore()
        col = (0.10 + 0.12 * shade, 0.36 + 0.22 * shade, 0.25 + 0.14 * shade)
        ctx.set_source_rgba(*col, alpha); ctx.fill()
    # reeding highlights on the visible edge
    if sx < 0.995 and detail > 0:
        ctx.set_line_width(1.2)
        for k in range(48):
            a = k / 48 * TAU
            yy = cy + R * math.sin(a)
            xe = R * math.cos(a)
            if xe * (1 if s * (1 if c >= 0 else -1) > 0 else -1) < 0:
                continue
            x1 = cx + xe * sx - front_off; x2 = cx + xe * sx + front_off
            ctx.set_source_rgba(*rgba(MINT, 0.10 * alpha * detail))
            ctx.move_to(x1, yy); ctx.line_to(x2, yy); ctx.stroke()

    # front face
    fx = cx + front_off
    ctx.save(); ctx.translate(fx, cy); ctx.scale(max(sx, 0.003) * (1 if c >= 0 else -1), 1)
    fg = cairo.LinearGradient(-R, -R, R, R)
    fg.add_color_stop_rgba(0, *rgba(hexrgb('6FD8A4'), alpha))
    fg.add_color_stop_rgba(0.35, *rgba(hexrgb('2F9A6C'), alpha))
    fg.add_color_stop_rgba(0.7, *rgba(hexrgb('1A6A4B'), alpha))
    fg.add_color_stop_rgba(1, *rgba(hexrgb('3FAE7E'), alpha))
    ctx.arc(0, 0, R, 0, TAU); ctx.set_source(fg); ctx.fill()
    # recessed inner field
    ig = cairo.LinearGradient(-R, -R, R, R)
    ig.add_color_stop_rgba(0, *rgba(hexrgb('17604A'), alpha))
    ig.add_color_stop_rgba(1, *rgba(hexrgb('0C3B2C'), alpha))
    ctx.arc(0, 0, R * 0.84, 0, TAU); ctx.set_source(ig); ctx.fill()
    if detail > 0:
        # rim
        rg = cairo.LinearGradient(-R, -R, R, R)
        rg.add_color_stop_rgba(0, *rgba(MINT_HI, 0.95 * alpha * detail))
        rg.add_color_stop_rgba(0.5, *rgba(GREEN, 0.8 * alpha * detail))
        rg.add_color_stop_rgba(1, *rgba(MINT, 0.9 * alpha * detail))
        ctx.set_line_width(R * 0.075); ctx.arc(0, 0, R * 0.94, 0, TAU); ctx.set_source(rg); ctx.stroke()
        ctx.set_line_width(1.6); ctx.set_source_rgba(*rgba(MINT, 0.55 * alpha * detail)); ctx.arc(0, 0, R * 0.72, 0, TAU); ctx.stroke()
        # cube motif
        ctx.set_line_width(3.0); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_source_rgba(*rgba(MINT_HI, 0.9 * alpha * detail))
        for (x1, y1), (x2, y2) in CUBE:
            ctx.move_to(x1, y1); ctx.line_to(x2, y2)
        ctx.stroke()
        # moving specular sheen
        shx = R * 1.4 * math.sin(th * 1.0 + 0.6)
        sg = cairo.LinearGradient(shx - R * 0.5, -R, shx + R * 0.5, R)
        sg.add_color_stop_rgba(0, 1, 1, 1, 0)
        sg.add_color_stop_rgba(0.5, 1, 1, 1, 0.10 * alpha * detail)
        sg.add_color_stop_rgba(1, 1, 1, 1, 0)
        ctx.arc(0, 0, R, 0, TAU); ctx.set_source(sg); ctx.fill()
    ctx.restore()
    # glow for rim + motif
    if detail > 0:
        gctx.save(); gctx.translate(fx, cy); gctx.scale(max(sx, 0.003), 1)
        gctx.set_source_rgba(*rgba(MINT, 0.55 * alpha * detail)); gctx.set_line_width(R * 0.10); gctx.arc(0, 0, R * 0.94, 0, TAU); gctx.stroke()
        gctx.set_line_width(5)
        for (x1, y1), (x2, y2) in CUBE:
            gctx.move_to(x1, y1); gctx.line_to(x2, y2)
        gctx.stroke(); gctx.restore()


def draw_coin_motif(ctx, gctx, cx, cy, a, scale=1.0):
    R = COIN_R
    ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale)
    ctx.set_line_width(1.6); ctx.set_source_rgba(*rgba(MINT, 0.55 * a)); ctx.arc(0, 0, R * 0.72, 0, TAU); ctx.stroke()
    ctx.set_line_width(3.0); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.set_source_rgba(*rgba(MINT_HI, 0.9 * a))
    for (x1, y1), (x2, y2) in CUBE:
        ctx.move_to(x1, y1); ctx.line_to(x2, y2)
    ctx.stroke(); ctx.restore()
    gctx.save(); gctx.translate(cx, cy); gctx.scale(scale, scale)
    gctx.set_source_rgba(*rgba(MINT, 0.55 * a)); gctx.set_line_width(5)
    for (x1, y1), (x2, y2) in CUBE:
        gctx.move_to(x1, y1); gctx.line_to(x2, y2)
    gctx.stroke(); gctx.restore()


def draw_card(ctx, gctx, t, m, content, cx, cy):
    """m: 0 = coin-sized circle, 1 = full card. content: 0..1 reveal of dashboard contents"""
    w = lerp(2 * COIN_R, CARD_W, m); h = lerp(2 * COIN_R, CARD_H, m); r = lerp(COIN_R, CARD_R, m)
    x, y = cx - w / 2, cy - h / 2
    R = COIN_R
    fa = lerp(1.0, 0.0, m)
    if fa > 0:
        hg = cairo.RadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.9)
        hg.add_color_stop_rgba(0, *rgba(GREEN, 0.22 * fa)); hg.add_color_stop_rgba(1, *rgba(GREEN, 0.0))
        ctx.set_source(hg); ctx.arc(cx, cy, R * 1.9, 0, TAU); ctx.fill()
    # coin-to-glass fill
    rrect(ctx, x, y, w, h, r)
    fg = cairo.LinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
    fg.add_color_stop_rgba(0, *rgba(hexrgb('6FD8A4'), fa))
    fg.add_color_stop_rgba(0.35, *rgba(hexrgb('2F9A6C'), fa))
    fg.add_color_stop_rgba(0.7, *rgba(hexrgb('1A6A4B'), fa))
    fg.add_color_stop_rgba(1, *rgba(hexrgb('3FAE7E'), fa))
    ctx.set_source(fg); ctx.fill_preserve()
    ctx.new_path()
    if fa > 0:
        iw, ih = w - 2 * R * 0.16 * (1 - m), h - 2 * R * 0.16 * (1 - m)
        rrect(ctx, cx - iw / 2, cy - ih / 2, iw, ih, max(0, r - R * 0.16 * (1 - m)))
        ig = cairo.LinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
        ig.add_color_stop_rgba(0, *rgba(hexrgb('17604A'), fa)); ig.add_color_stop_rgba(1, *rgba(hexrgb('0C3B2C'), fa))
        ctx.set_source(ig); ctx.fill()
    rrect(ctx, x, y, w, h, r)
    gl = cairo.LinearGradient(x, y, x + w, y + h)
    gl.add_color_stop_rgba(0, *rgba(MINT, 0.13 * m))
    gl.add_color_stop_rgba(0.6, *rgba(MINT, 0.05 * m))
    gl.add_color_stop_rgba(1, *rgba(MINT, 0.03 * m))
    ctx.set_source(gl); ctx.fill_preserve()
    ctx.new_path()
    # border (the coin rim becomes the card edge)
    bw = lerp(COIN_R * 0.075, 1.6, m)
    ins = lerp(COIN_R * 0.06, 0.0, m)
    rrect(ctx, x + ins, y + ins, w - 2 * ins, h - 2 * ins, r - ins)
    ctx.set_line_width(bw); ctx.set_source_rgba(*rgba(MINT, lerp(0.9, 0.42, m))); ctx.stroke()
    gctx.set_line_width(bw + 3); gctx.set_source_rgba(*rgba(MINT, lerp(0.55, 0.18, m))); rrect(gctx, x + ins, y + ins, w - 2 * ins, h - 2 * ins, r - ins); gctx.stroke()
    # top inner highlight
    if m > 0.5:
        hl = cairo.LinearGradient(x, y, x + w, y)
        hl.add_color_stop_rgba(0, 1, 1, 1, 0)
        hl.add_color_stop_rgba(0.5, 1, 1, 1, 0.18 * (m - 0.5) * 2)
        hl.add_color_stop_rgba(1, 1, 1, 1, 0)
        ctx.set_source(hl); ctx.set_line_width(1); ctx.move_to(x + r, y + 1); ctx.line_to(x + w - r, y + 1); ctx.stroke()
    if content <= 0:
        return
    ox, oy = cx - CX, cy - CY  # card drift
    L = LAYOUT
    # header
    for i, s in enumerate(header_shapes()):
        a = float(smooth((content - 0.05 * i) / 0.4))
        if a <= 0: continue
        slide = (1 - a) * 14
        if s[0] == 'circle':
            ctx.set_source_rgba(*rgba(MINT, 0.7 * a)); ctx.set_line_width(2)
            ctx.arc(s[1] + ox, s[2] + oy + slide, s[3], 0, TAU); ctx.stroke()
            ctx.set_source_rgba(*rgba(MINT, 0.25 * a)); ctx.arc(s[1] + ox, s[2] + oy + slide, s[3] * 0.45, 0, TAU); ctx.fill()
        elif s[0] == 'pill':
            rrect(ctx, s[1] + ox, s[2] + oy + slide, s[3], s[4], s[4] / 2)
            ctx.set_source_rgba(*rgba(MINT_HI if s[5] > 0.8 else MINT, s[5] * a)); ctx.fill()
            if s[5] > 0.8:
                gctx.set_source_rgba(*rgba(MINT, 0.45 * a)); rrect(gctx, s[1] + ox, s[2] + oy + slide, s[3], s[4], s[4] / 2); gctx.fill()
        else:
            rrect(ctx, s[1] + ox, s[2] + oy + slide, s[3], s[4], s[4] / 2)
            ctx.set_source_rgba(*rgba(MINT, 0.5 * a)); ctx.set_line_width(1.4); ctx.stroke()
            ctx.set_source_rgba(*rgba(MINT, 0.85 * a)); ctx.arc(s[1] + ox + s[3] - s[4] / 2, s[2] + oy + slide + s[4] / 2, s[4] / 2 - 5, 0, TAU); ctx.fill()
    # grid
    ax0, ay0, ax1, ay1 = [v + o for v, o in zip(L['area'], (ox, oy, ox, oy))]
    ga = float(smooth((content - 0.2) / 0.4))
    ctx.set_dash([2, 8]); ctx.set_line_width(1)
    for k in range(4):
        yy = ay0 + (ay1 - ay0) * k / 3
        ctx.set_source_rgba(*rgba(MINT, 0.07 * ga)); ctx.move_to(ax0, yy); ctx.line_to(ax1, yy); ctx.stroke()
    ctx.set_dash([])
    # balance area: line draws in, then the fill rises in
    draw_u = float(ease_io((content - 0.15) / 0.65))
    if draw_u > 0:
        n = max(2, int(len(AREA_X) * draw_u))
        X, Y = AREA_X[:n] + ox, AREA_Y[:n] + oy
        fill_a = float(smooth((content - 0.45) / 0.5))
        if fill_a > 0:
            ctx.move_to(X[0], ay1)
            for xx, yy in zip(X, Y): ctx.line_to(xx, yy)
            ctx.line_to(X[-1], ay1); ctx.close_path()
            fgd = cairo.LinearGradient(0, ay0, 0, ay1)
            fgd.add_color_stop_rgba(0, *rgba(GREEN, 0.42 * fill_a))
            fgd.add_color_stop_rgba(1, *rgba(GREEN, 0.0))
            ctx.set_source(fgd); ctx.fill()
            # glow of the fill
            gctx.move_to(X[0], ay1)
            for xx, yy in zip(X, Y): gctx.line_to(xx, yy)
            gctx.line_to(X[-1], ay1); gctx.close_path()
            g2 = cairo.LinearGradient(0, ay0, 0, ay1)
            g2.add_color_stop_rgba(0, *rgba(GREEN, 0.30 * fill_a)); g2.add_color_stop_rgba(1, *rgba(GREEN, 0))
            gctx.set_source(g2); gctx.fill()
        for c_ in (ctx, gctx):
            c_.move_to(X[0], Y[0])
            for xx, yy in zip(X[1:], Y[1:]): c_.line_to(xx, yy)
        ctx.set_source_rgba(*rgba(MINT_HI, 0.95)); ctx.set_line_width(2.6); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
        gctx.set_source_rgba(*rgba(MINT, 0.9)); gctx.set_line_width(6); gctx.stroke()
        # light sweep across the balance area
        sw = float(clamp01((t - 4.85) / 0.75))
        if 0 < sw < 1:
            sx_ = ax0 - 160 + sw * (ax1 - ax0 + 320)
            sg = cairo.LinearGradient(sx_ - 90, 0, sx_ + 90, 0)
            sg.add_color_stop_rgba(0, 1, 1, 1, 0); sg.add_color_stop_rgba(0.5, 1, 1, 1, 0.09); sg.add_color_stop_rgba(1, 1, 1, 1, 0)
            ctx.move_to(X[0], ay1)
            for xx, yy in zip(X, Y): ctx.line_to(xx, yy)
            ctx.line_to(X[-1], ay1); ctx.close_path(); ctx.set_source(sg); ctx.fill()
        # end dot
        if draw_u >= 1:
            pulse = 0.5 + 0.5 * math.sin((t - 4.8) * 5.0)
            ex, ey = X[-1], Y[-1]
            ctx.set_source_rgba(*rgba(MINT, 0.18 + 0.12 * pulse)); ctx.arc(ex, ey, 12 + 6 * pulse, 0, TAU); ctx.fill()
            ctx.set_source_rgba(*rgba(MINT_HI, 1)); ctx.arc(ex, ey, 5.5, 0, TAU); ctx.fill()
            gctx.set_source_rgba(*rgba(MINT, 0.9)); gctx.arc(ex, ey, 10, 0, TAU); gctx.fill()


def draw_atmosphere(ctx, t):
    d = DUST
    ang = TAU * t / T * d['k'] + d['ph']
    xs = d['x'] + d['rad'] * np.cos(ang)
    ys = d['y'] + d['rad'] * 0.6 * np.sin(ang)
    tw = 0.55 + 0.45 * np.sin(TAU * d['tw'] * t / T + d['tph'])
    for x, y, z, w_ in zip(xs, ys, d['depth'], tw):
        r = 0.6 + 1.6 * z
        a = (0.10 + 0.32 * z) * w_
        ctx.set_source_rgba(*rgba(MINT, a)); ctx.arc(x, y, r, 0, TAU); ctx.fill()


def bokeh_layer(t):
    q = np.zeros((H // 4, W // 4, 3), np.uint8)
    b = BOKEH
    for i in range(BOKEH_N):
        a = TAU * t / T + b['ph'][i]
        x = (b['x'][i] + b['orb'][i] * math.cos(a)) / 4
        y = (b['y'][i] + b['orb'][i] * 0.7 * math.sin(a)) / 4
        val = b['a'][i] * (0.75 + 0.25 * math.sin(TAU * t / T * 2 + b['ph'][i]))
        col = tuple(int(255 * val * c) for c in MINT[::-1])
        cv2.circle(q, (int(x), int(y)), int(b['r'][i] / 4), col, -1, cv2.LINE_AA)
    q = cv2.GaussianBlur(q, (0, 0), 12)
    return cv2.resize(q, (W, H), interpolation=cv2.INTER_LINEAR)


# ---------------------------------------------------------------- frame
SURF = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
GSURF = cairo.ImageSurface(cairo.FORMAT_ARGB32, W // 4, H // 4)

def render(t):
    t = t % T
    arr = np.ndarray((H, W, 4), np.uint8, buffer=SURF.get_data())
    breath = 0.5 + 0.5 * wave(t, 1, -1.0)
    bg = cv2.addWeighted(BG0, 1.0, BG_DELTA, breath, 0)
    bg = cv2.add(bg, bokeh_layer(t))
    arr[:, :, :3] = bg
    arr[:, :, 3] = 255
    SURF.mark_dirty()
    ctx = cairo.Context(SURF)
    garr = np.ndarray((H // 4, W // 4, 4), np.uint8, buffer=GSURF.get_data())
    garr[:] = 0
    GSURF.mark_dirty()
    gctx = cairo.Context(GSURF)
    gctx.scale(0.25, 0.25)
    gctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)

    draw_atmosphere(ctx, t)

    # chart
    draw_candles(ctx, gctx, t)

    # coin -> card
    cx, cy = coin_center(t)
    if 2.0 < t < 3.55:
        a = float(smooth((t - 2.15) / 0.45))
        draw_coin(ctx, gctx, t, a, 1.0)
    elif 3.55 <= t < 6.2:
        m = float(ease_io((t - 3.55) / 0.80))
        detail = 1 - float(smooth((t - 3.50) / 0.30))
        content = float(clamp01((t - 4.10) / 0.80))
        # wipe the card away left to right as its particles leave
        wipe = float(clamp01((t - 5.55) / 0.55))
        if wipe < 1:
            if wipe > 0:
                ctx.push_group(); gctx.push_group()
            draw_card(ctx, gctx, t, m, content, cx, cy)
            if detail > 0.01:
                draw_coin_motif(ctx, gctx, cx, cy, detail, 1.0 + 0.25 * (1 - detail))
            if wipe > 0:
                X = CX - CARD_W / 2 - 80 + wipe * (CARD_W + 160)
                for c_ in (ctx, gctx):
                    pat = c_.pop_group()
                    mask = cairo.LinearGradient(X - 70, 0, X + 70, 0)
                    mask.add_color_stop_rgba(0, 0, 0, 0, 0)
                    mask.add_color_stop_rgba(1, 0, 0, 0, 1)
                    c_.set_source(pat); c_.mask(mask)

    # morph particles
    pos, alpha, moving = particles(t)
    pos_prev, _, _ = particles(t - 1 / 45)
    vis = alpha > 0.01
    for (x, y), (px, py), a, s, b, mv in zip(pos[vis], pos_prev[vis], alpha[vis], P_SIZE[vis], P_BRIGHT[vis], moving[vis]):
        col = MINT_HI if b > 0.85 else MINT
        if mv and (abs(x - px) + abs(y - py)) > 2:
            ctx.set_line_width(s * 1.4); ctx.set_source_rgba(*rgba(col, a * b * 0.9))
            ctx.move_to(px, py); ctx.line_to(x, y); ctx.stroke()
        else:
            ctx.set_source_rgba(*rgba(col, a * b)); ctx.arc(x, y, s, 0, TAU); ctx.fill()
        gctx.set_source_rgba(*rgba(MINT, a * b * 0.6)); gctx.arc(x, y, s * 2.2, 0, TAU); gctx.fill()

    SURF.flush(); GSURF.flush()
    frame = arr[:, :, :3].copy()
    g = garr[:, :, :3]
    g1 = cv2.GaussianBlur(g, (0, 0), 2.5)
    g2 = cv2.GaussianBlur(g, (0, 0), 9)
    glow = cv2.addWeighted(g1, 0.9, g2, 1.1, 0)
    glow = cv2.resize(glow, (W, H), interpolation=cv2.INTER_LINEAR)
    frame = cv2.add(frame, glow)
    return frame


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'stills':
        os.makedirs('stills', exist_ok=True)
        for ts in sys.argv[2].split(','):
            cv2.imwrite(f'stills/t{float(ts):.2f}.png', render(float(ts)))
        print('stills done')
    elif mode == 'video':
        out = sys.argv[2]
        tmp = out + '.part.mkv'
        p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv444p', tmp], stdin=subprocess.PIPE)
        n = int(round(T * FPS))
        for i in range(n):
            p.stdin.write(render(i / FPS).tobytes())
            if i % 30 == 0:
                print('frame', i, flush=True)
        p.stdin.close()
        if p.wait() == 0:
            os.replace(tmp, out)
            print('video done')
