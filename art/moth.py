"""The moth for the headset. Writes public/moth.bin. Usage: python art/moth.py

Wings are flat sheets (wingshape.py) that a table of poses bends into space: closed (0) to open (1). Everything that
grows on a wing (veins, fringe, fur) is stored as a place on the sheet, so one table moves it all.
Bones: 0 still, 1 body, 2 head, 3-5 left antenna, 6-8 right antenna, 9 abdomen, from 10 three for each leg (upper, lower,
foot): left fore, left middle, right fore, right middle. src/moth/leg.ts holds the same joints.
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import wingshape as ws
from shape import *
import atlas

rng = np.random.default_rng(11)
STUMP = 1.13                                   # top of the stump
T, TR = np.array([0, 1.665, 0]), np.array([.205, .275, .180])      # thorax
H, HR = np.array([0, 1.985, .085]), np.array([.128, .118, .122])   # head
EYE, ER = np.array([.106, .008, .080]), np.array([.083, .088, .082])
SCALE = 1.20
HINGE = {'fore': np.array([.105, 1.84, -.055]), 'hind': np.array([.10, 1.72, -.095])}
KINDS = ('fore', 'hind')
NU, NV, NP = 64, 32, 17                        # the table of poses

# ---------------------------------------------------------------- wings
def bend(x, knots, angles): return np.radians(np.interp(x, knots, angles))
def wing_map(kind, q, p):
    """Place (n,2) on the flat right wing to space. Closed, she carries them as a resting moth does: the leading edges
    outside, the sheets lying over her front like a tent, one over the other. They open by turning in the shoulder, so
    the same broad side is seen all the way."""
    fore = kind == 'fore'; q = q * SCALE
    sweep = 1 - smooth(0, 1, p); fold = 1 - smooth(.10, .78, p)
    r = np.hypot(q[:, 0], q[:, 1]); a = np.arctan2(q[:, 1], q[:, 0])
    # the sheet folds like a fan towards its leading edge
    lead = math.radians(21 if fore else -17); a = lead + (a - lead) * (1 - (.16 if fore else .50) * sweep)
    a = a - math.radians(93 if fore else 58) * sweep + (0 if fore else math.radians(3)) * (1 - sweep)
    x, y = r * np.cos(a), r * np.sin(a); side = smooth(0, .50, r)
    s = np.linspace(-1.2, 2.3, 701)
    if fore: open_, shut = bend(s, [-.4, 0, .4, .9, 1.4, 1.9], [-16, -14, 0, 20, 44, 62]), bend(s, [-.7, -.25, .1, .35, .6, 1.0, 1.6], [16, 4, -16, -40, -62, -40, 0])
    else: open_, shut = bend(s, [-.4, 0, .4, .8, 1.3], [-20, -18, -4, 12, 28]), bend(s, [-.7, -.25, .1, .35, .6, 1.0], [16, 4, -14, -36, -56, -30])
    th = open_ * (1 - fold) + shut * fold; d = s[1] - s[0]
    X = np.cumsum(np.cos(th)) * d; Z = np.cumsum(np.sin(th)) * d; X -= np.interp(0, s, X); Z -= np.interp(0, s, Z)
    px, pz, an = np.interp(x, s, X), np.interp(x, s, Z), np.interp(x, s, th)
    n = np.stack([-np.sin(an), np.zeros_like(an), np.cos(an)], 1)      # the side she shows
    # over her front: from the shoulder forward, and out again round the knees
    pz = pz + fold * side * ((.445 if fore else .395) - .05 * smooth(.9, 1.8, r)); px = px + fold * side * (.07 + .020 * np.sin(y * 8.5 + 1.2) + .010 * np.sin(y * 21 + r * 6)); y = y * (1 - .115 * sweep)
    # the sheet is stiff but not a board: it billows a little between hinge and margin
    w = .012 * np.sin(q[:, 0] * 7 + q[:, 1] * 5) * np.clip(r, 0, 1.2) + .007 * np.sin(q[:, 1] * 19 - q[:, 0] * 7) * np.clip(r - .4, 0, 1)
    w = w - .10 * (1 - fold) * np.clip(r - .8, 0, 2)**2 * (.5 if fore else .2)
    if not fore:                                # the tails turn and trail
        k = np.clip(-q[:, 1] / SCALE - .95, 0, 1); w = w + .30 * k**1.5 * np.sin(k * 5) * (1 - .6 * fold); px = px + .10 * k**1.3 * np.sin(k * 6) * (1 - fold); pz = pz - .05 * np.sin(np.pi * np.clip(p, 0, 1)) * side
    o = HINGE[kind]; return np.stack([px + o[0], y + o[1], pz + o[2]], 1) + n * w[:, None]

def pose_table():
    P = np.zeros((NP, 2 * NV, NU, 4), 'f4'); N = np.zeros_like(P)
    for k, kind in enumerate(KINDS):
        G = ws.grid(kind, NU, NV); e = 2e-3; q = G.reshape(-1, 2)
        for i in range(NP):
            p = i / (NP - 1); A = wing_map(kind, q, p); B = wing_map(kind, q + (e, 0), p); C = wing_map(kind, q + (0, e), p)
            P[i, k * NV:(k + 1) * NV, :, :3] = A.reshape(NU, NV, 3).transpose(1, 0, 2)
            N[i, k * NV:(k + 1) * NV, :, :3] = unit(np.cross(B - A, C - A)).reshape(NU, NV, 3).transpose(1, 0, 2)
    return P, N

# the flat sheet the other way round: from a place in metres to (u, v)
FINE = {k: ws.grid(k, 560, 240) for k in KINDS}
def to_uv(kind, q):
    g = FINE[kind]; flat = g[::4, ::4].reshape(-1, 2); out = np.empty((len(q), 2)); nu, nv = g.shape[:2]; cu, cv = g[::4, ::4].shape[:2]
    for i in range(0, len(q), 2000):
        a = ((q[i:i + 2000, None] - flat[None])**2).sum(-1).argmin(1); iu, iv = a // cv * 4, a % cv * 4; best = np.full(len(a), 9.); bu, bv = iu, iv
        for du in range(-4, 5):
            for dv in range(-4, 5):
                ju, jv = np.clip(iu + du, 0, nu - 1), np.clip(iv + dv, 0, nv - 1); dd = ((g[ju, jv] - q[i:i + 2000])**2).sum(-1); w = dd < best; best = np.where(w, dd, best); bu, bv = np.where(w, ju, bu), np.where(w, jv, bv)
        out[i:i + 2000] = np.stack([bu / (nu - 1), bv / (nv - 1)], 1)
    return out

def on_wing(kind, uv, height=0., out=0., t=0., rnd=0.):
    """at: u, v, wing (0 fore, 1 hind); off: height above the sheet and distance beyond its edge."""
    n = len(uv); b = lambda x: np.broadcast_to(np.asarray(x, float), (n,))
    return {'at': np.stack([uv[:, 0], uv[:, 1], b(KINDS.index(kind))], 1), 'off': np.stack([b(height), b(out), b(t), b(rnd)], 1)}
def both_sides(m):
    n = len(m['at']); s = {k: np.concatenate([v, v]) for k, v in m.items() if k != 'index'}
    s['at'] = np.concatenate([s['at'], np.r_[np.ones(n), -np.ones(n)][:, None]], 1); s['index'] = np.concatenate([m['index'], m['index'][:, ::-1] + n]); return s
def in_picture(m):
    out = np.zeros((len(m['at']), 2))
    for k, kind in enumerate(KINDS):
        w = m['at'][:, 2] == k; a = m['at'][w]; A, B = ws.resample(getattr(ws, kind.upper() + '_LEAD'), 800), ws.resample(getattr(ws, kind.upper() + '_TRAIL'), 800); i = np.round(a[:, 0] * 799).astype(int); v = a[:, 1:2] * .97 + .015; out[w] = atlas.place(kind, A[i] * (1 - v) + B[i] * v)
    return out
def sheet(nu, nv):
    parts = []
    for kind in KINDS:
        # closer together at the root, where the sheet bends most
        u, v = np.linspace(0, 1, nu)**.92, np.linspace(0, 1, nv); uv = np.stack(np.meshgrid(u, v, indexing='ij'), -1).reshape(-1, 2); m = on_wing(kind, uv); m['index'] = grid_faces(nu, nv); parts.append(m)
    return both_sides(join(parts))

VEINS = {
    'fore': [([(0, .02), (.35, .15), (.72, .24)], 1.), ([(0, -.04), (.35, .03), (.70, .05)], 1.), ([(0, -.10), (.4, -.17), (.85, -.325)], .9), ([(0, -.16), (.3, -.25), (.55, -.312)], .7), ([(.72, .24), (.74, .155), (.70, .05)], .55)]
            + [([a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + .02), b], .7) for a, b in (((.72, .24), (1.58, .505)), ((.72, .24), (1.525, .405)), ((.73, .19), (1.46, .30)), ((.73, .15), (1.385, .16)), ((.72, .10), (1.335, .03)), ((.71, .06), (1.285, -.11)), ((.70, .05), (1.19, -.255)), ((.52, .043), (1.02, -.322)))],
    'hind': [([(0, -.05), (.2, -.10), (.45, -.24)], 1.), ([(0, -.09), (.14, -.22), (.36, -.40)], 1.), ([(0, -.12), (.05, -.3), (.11, -.5)], .8), ([(.45, -.24), (.45, -.33), (.36, -.40)], .55)]
            + [([a, m or ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - .02), b], .7) for a, b, m in (((.45, -.24), (.925, -.29), None), ((.45, -.24), (.965, -.46), None), ((.44, -.31), (.90, -.66), None), ((.42, -.36), (.735, -.82), None), ((.39, -.39), (.635, -1.42), (.565, -.95)), ((.37, -.40), (.545, -1.38), (.50, -.93)), ((.36, -.40), (.31, -.79), None), ((.12, -.24), (.17, -.62), None))],
}
def veins():
    parts = []
    def add(kind, c, thick, taper=.45, n=14):
        c = ws.resample(c, n); t = unit(np.gradient(c, axis=0)); o = np.stack([-t[:, 1], t[:, 0]], 1); s = np.linspace(0, 1, n); w = thick * (1 - (1 - taper) * s)
        rows = [(0, 1.), (1, 0), (0, -1.), (-1, 0)]; ms = []
        for sx, h in rows: ms.append(on_wing(kind, to_uv(kind, c + o * (w * sx)[:, None]), w * h * .8, 0, s, .5 + .5 * h))
        m = {k: np.stack([r[k] for r in ms], 1).reshape(n * 4, -1) for k in ms[0]}; m['index'] = grid_faces(n, 4, True); parts.append(m)
    for kind in KINDS:
        for pts, k in VEINS[kind]: add(kind, ws.spline(pts, 20), .0062 * k, .5)
    # the leading edge is a rod
    add('fore', ws.FORE_LEAD * (1, 1) - (0, .004), .013, .32, 40); add('hind', ws.HIND_LEAD[:200] + (0, -.004), .006, .5, 30)
    return both_sides(join(parts))
def fringe():
    """Every edge of a moth ends in fine long scales: a soft band that the shader lets run out."""
    parts = []
    for kind, cols in (('fore', ((1, .017), (0, .007))), ('hind', ((1, .016), (0, .015)))):
        for v, L in cols:
            n = 150; u = np.linspace(.03, .998, n); uv = np.stack([np.repeat(u, 2), np.full(2 * n, float(v))], 1); t = np.tile([0., 1.], n)
            m = on_wing(kind, uv, 0, np.where(t > 0, L, -.003), t, np.repeat(u, 2)); m['index'] = grid_faces(n, 2); parts.append(m)
    return both_sides(join(parts))

# ---------------------------------------------------------------- fur
def occlusion(P, N):
    """How much of the open air a hair root sees past her own round parts."""
    o = np.ones(len(P))
    for c, r in ((T, TR), (H, HR * 1.05), (np.array([0, 1.36, -.06]), np.array([.17, .16, .15])), (np.array([0, STUMP - .12, 0]), np.array([.28, .12, .28]))):
        d = c - P; l = np.linalg.norm(d, axis=1) + 1e-6; rr = np.mean(r); s = np.clip(rr / np.maximum(l, rr * 1.02), 0, .98)**2
        inside = np.linalg.norm((P - c) / r, axis=1) < 1.12
        o *= np.where(inside, 1, 1 - np.clip((d / l[:, None] * N).sum(1) * .75 + .25, 0, 1) * s * 1.05)
    return np.clip(o, .08, 1)
def locks(R, N, comb, L, W, bone, tone, lie=.65, wild=.14, rows=3, curl=.0, clump=.35):
    """Locks of hair: narrow curved blades. R roots, N skin normals, comb the way they lie."""
    n = len(R); L = np.broadcast_to(L, (n,)) * rng.uniform(.65, 1.2, n); W = np.broadcast_to(W, (n,)) * rng.uniform(.7, 1.3, n) * WIDE
    N = unit(N); comb = unit(comb - N * (comb * N).sum(1)[:, None])
    # neighbours lean the same way, as fur parts into larger tufts
    q = R * 13; sway = np.stack([np.sin(q[:, 1] * 1.7 + q[:, 0] * 2.1 + 1), np.sin(q[:, 0] * 1.9 + q[:, 2] * 1.3 + 4), np.sin(q[:, 2] * 2.3 + q[:, 1] * 1.1 + 2)], 1) * clump
    d0 = unit(N * (1 - lie * .45) + comb * lie * .55 + rng.normal(0, wild, (n, 3)) + sway * .4); d1 = unit(N * (1 - lie) * .7 + comb * (lie + .15) + rng.normal(0, wild, (n, 3)) + sway * .7)
    t = np.linspace(0, 1, rows); P = R[:, None] - N[:, None] * .006 + L[:, None, None] * (d0[:, None] * (t - .5 * t * t)[None, :, None] + d1[:, None] * (.5 * t * t)[None, :, None] * 1.1)
    roll = rng.normal(0, .45, n); S = unit(np.cross(d1, N)); S = unit(S * np.cos(roll)[:, None] + N * np.sin(roll)[:, None])
    w = np.array([.75, 1.0, 0]) if rows == 3 else np.r_[.7, 1, .8, 0]
    V, U, TT, NN = [], [], [], []
    for i in range(rows):
        tan = unit(d0 * (1 - t[i]) + d1 * t[i]); up = unit(N * .75 + d0 * .55 * t[i])
        for s in ((-1, 1) if i < rows - 1 else (0,)):
            V.append(P[:, i] + S * (W * w[i] * s * .5)[:, None]); U.append(np.stack([np.full(n, .5 + .5 * s), np.full(n, t[i])], 1)); TT.append(tan); NN.append(unit(up + S * s * .55))
    k = len(V); f = [[2 * i, 2 * i + 1, 2 * i + 2] for i in range(rows - 2)] + [[2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(rows - 2)] + [[k - 3, k - 2, k - 1]]
    st = lambda a: np.stack(a, 1).reshape(n * k, -1); o = occlusion(R, N); rn = rng.random(n); rep = lambda a: np.repeat(a, k, 0)
    bone = np.broadcast_to(np.asarray(bone, float), (n, 3))
    return {'position': st(V), 'normal': st(NN), 'tangent': st(TT), 'info': np.concatenate([st(U), rep(rn)[:, None], rep(o)[:, None]], 1), 'bone': rep(bone), 'tone': rep(np.broadcast_to(np.asarray(tone, float), (n, 3))),
            'index': (np.array(f)[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 3)}
IVORY, CREAM, WINE, OCHRE, GREY = (.93, .90, .84), (.97, .94, .86), (.36, .10, .12), (.74, .55, .38), (.70, .66, .60)
def mix(a, b, k): k = np.asarray(k)[:, None]; return np.asarray(a) * (1 - k) + np.asarray(b) * k
def scatter(n, c, r):
    """Even roots over an ellipsoid (golden spiral, shaken)."""
    i = np.arange(n) + .5; ph = np.arccos(1 - 2 * i / n); a = math.pi * (1 + 5**.5) * i; D = unit(np.stack([np.cos(a) * np.sin(ph), np.cos(ph), np.sin(a) * np.sin(ph)], 1) + rng.normal(0, .02, (n, 3)))
    return np.array(c) + D * np.array(r), unit(D / np.array(r))
def lump(P, f=9.):
    return .5 + .25 * (np.sin(P[:, 0] * f * 1.3 + P[:, 1] * f + 1) + np.sin(P[:, 1] * f * 1.7 - P[:, 2] * f * 1.1 + 3) * np.sin(P[:, 0] * f * .7 + 2))
def groom(m):
    """No hair in or before her eyes; and the foremost locks first, so that they spare the card what lies behind them."""
    P = m['position'].reshape(-1, 5, 3); keep = np.ones(len(P), bool)
    for s in (-1, 1): q = (P - H - EYE * (s, 1, 1)) / ER; keep &= ~((np.linalg.norm(q, axis=2) < 1.03) | ((np.hypot(q[..., 0], q[..., 1]) < .96) & (q[..., 2] > 0))).any(1)
    order = np.flatnonzero(keep); order = order[np.argsort(-P[order, :, 2].mean(1), kind='stable')]
    out = {k: v.reshape(len(P), 5, -1)[order].reshape(len(order) * 5, -1) for k, v in m.items() if k != 'index'}
    out['index'] = (m['index'][:3][None] - m['index'][:3].min() + (np.arange(len(order)) * 5)[:, None, None]).reshape(-1, 3); return out
WIDE = 1.
def body_fur(d=1.):
    parts = []; D = lambda n: int(n * d)
    # chest: long in front, parted by its own weight
    R, N = scatter(D(3300), T, TR); k = (N[:, 1] < .90) & (N[:, 2] > -.45); R, N = R[k], N[k]; front = np.clip(N[:, 2], 0, 1); low = np.clip((T[1] - R[:, 1]) / .27, -1, 1)
    comb = np.stack([N[:, 0] * .55 + .12 * np.sin(R[:, 1] * 21), -np.ones(len(R)), N[:, 2] * .25], 1); L = .135 + .075 * front * np.clip(.5 + low, 0, 1) + .03 * np.clip(-low, 0, 1)
    parts.append(locks(R, N, comb, L, .019, (1, 1, 0), mix(IVORY, GREY, .55 * lump(R) * np.clip(1.1 - front, .25, 1)), lie=.64, wild=.17))
    # the mane under her head turns with it
    n = D(2300); a = rng.uniform(0, 2 * np.pi, n); h = rng.uniform(-.13, .055, n); rr = .135 - .62 * np.minimum(h, 0); N = unit(np.stack([np.sin(a), .25 + h * 5, np.cos(a)], 1)); R = np.stack([rr * np.sin(a), T[1] + .225 + h, .025 + rr * np.cos(a)], 1)
    k = N[:, 2] > -.45; R, N, a, h = R[k], N[k], a[k], h[k]; b = np.stack([np.ones(len(R)), np.full(len(R), 2.), np.clip((h + .10) / .19, 0, .85)], 1)
    parts.append(locks(R, N, np.stack([np.sin(a) * .7, -np.ones(len(a)), np.cos(a) * .7], 1), np.where(h < -.02, .215, .165), .019, b, mix(CREAM, IVORY, lump(R, 14)), lie=.50, wild=.22))
    # epaulettes: the long hair over the shoulders, where a moth is widest
    n = D(620); sx = np.where(rng.random(n) < .5, -1., 1.); e = rng.normal(0, 1, (n, 3)); N = unit(np.stack([sx * (.8 + .3 * np.abs(e[:, 0])), .45 + .5 * e[:, 1], .55 + .5 * e[:, 2]], 1)); R = np.stack([sx * .165, np.full(n, T[1] + .165), np.full(n, .0)], 1) + N * np.array([.075, .085, .095]); parts.append(locks(R, N, np.stack([sx * .55, -np.ones(n), .25 + 0 * sx], 1), .225, .021, (1, 1, 0), mix(CREAM, IVORY, lump(R, 12)), lie=.55, wild=.20))
    # a dark collar behind the head, where the leading edges of the wings begin
    n = D(420); a = np.pi + rng.uniform(-2.0, 2.0, n); N = unit(np.stack([np.sin(a), 0 * a + .8, np.cos(a)], 1)); R = np.stack([.135 * np.sin(a), T[1] + .235 + rng.normal(0, .012, n), .01 + .125 * np.cos(a)], 1)
    parts.append(locks(R, N, np.stack([np.sin(a), .5 + 0 * a, np.cos(a)], 1), .085, .014, (1, 2, .3), mix(WINE, OCHRE, .35 * rng.random(n)), lie=.35))
    # abdomen, in rings
    P, t, rad = ABDOMEN(); m = len(P); _, NN, BB = frame(P)
    n = D(1900); i = rng.integers(1, m - 1, n); a = rng.uniform(0, 2 * np.pi, n); N = np.cos(a)[:, None] * NN[i] + np.sin(a)[:, None] * BB[i]; R = P[i] + rad[i][:, None] * N; k = (R[:, 1] > STUMP + .01) & (N[:, 2] > -.35); i, N, R = i[k], N[k], R[k]; tan = unit(np.gradient(P, axis=0))[i]
    w = t[i]; ring = .5 + .5 * np.cos(w * 2 * np.pi * 6); parts.append(locks(R, N, tan, .075, .019, np.stack([np.ones(len(R)), np.full(len(R), 9.), np.clip(w * 1.6, 0, 1)], 1), mix(IVORY, OCHRE, .35 * ring), lie=.75))
    # head: short on the face, longer on the crown
    R, N = scatter(D(2300), (0, 0, 0), HR); near = np.minimum(*[np.linalg.norm((R - EYE * (s, 1, 1)) / ER, axis=1) for s in (-1, 1)]); k = (near > 1.03) & (N[:, 2] > -.55); R, N, near = R[k], N[k], near[k]
    up = smooth(-.02, .075, R[:, 1]); face = np.clip(N[:, 2], 0, 1) * (np.abs(R[:, 0]) < .055); comb = np.stack([N[:, 0] * .5 + np.sign(R[:, 0]) * .35 * (1 - np.abs(up * 2 - 1) * .6), -1. + 1.55 * up, .35 - .9 * up], 1); L = (.046 + .016 * up) * np.clip(.42 + (near - 1) * 1.5, .42, 1) * (1 - .35 * face)
    parts.append(locks(R + H, N, comb, L, .0115, (2, 2, 0), mix(mix(CREAM, IVORY, lump(R, 20)), OCHRE, .4 * face * smooth(.05, -.06, R[:, 1])), lie=.62, wild=.13, clump=.2))
    # short hair in the gap between the eyes
    n = D(520); x, y = rng.uniform(-.021, .021, n), rng.uniform(-.095, .085, n); N = unit(np.stack([x / HR[0]**2, y / HR[1]**2, np.sqrt(np.clip(1 - (x / HR[0])**2 - (y / HR[1])**2, .05, 1)) / HR[2]], 1)); R = H + np.stack([x, y, HR[2] * np.sqrt(np.clip(1 - (x / HR[0])**2 - (y / HR[1])**2, .02, 1))], 1)
    parts.append(locks(R, N, np.stack([x * 3, -1 + 0 * x, .2 + 0 * x], 1), .040, .0085, (2, 2, 0), mix(CREAM, OCHRE, .30 * rng.random(n)), lie=.62, wild=.08, clump=.1))
    # legs
    for leg, (K, s) in enumerate(LEGS()):
        P = K; m = len(P); T_, NN, BB = frame(P); n = D(430); u = rng.random(n)**1.1 * .93; i = (u * (m - 1)).astype(int); a = rng.uniform(0, 2 * np.pi, n); N = np.cos(a)[:, None] * NN[i] + np.sin(a)[:, None] * BB[i]; R = P[i] + N * LEG_R(u)[:, None]
        parts.append(locks(R, N, T_[i] + (0, -.5, 0), np.interp(u, [0, .3, .5, .9], [.085, .062, .034, .016]), np.interp(u, [0, .5, .9], [.018, .013, .009]), leg_bones(leg, i / (m - 1)), mix(IVORY, OCHRE, .8 * smooth(.45, .9, u)), lie=.72))
    parts += back_fur(d)
    if d == 1: parts += leg_down()
    return groom(join(parts))
def back_fur(d=1.):
    """Her back below the wings: hidden on the stump, seen from the side when she flies past. Few, long and broad locks."""
    global rng; keep, rng = rng, np.random.default_rng(83); out = []
    # from the breast down over the joint
    R, N = scatter(int(1500 * d), T, TR); k = (N[:, 2] <= -.40) & (R[:, 1] < 1.70); R, N = R[k], N[k]
    out.append(locks(R, N, np.stack([N[:, 0] * .3, -np.ones(len(R)), -.35 + 0 * R[:, 0]], 1), .150, .027, (1, 1, 0), mix(IVORY, GREY, .55 * lump(R)), lie=.74, wild=.13))
    # the upper side of the abdomen, along it
    P, t, rad = ABDOMEN(); m = len(P); _, NN, BB = frame(P); n = int(1500 * d); i = rng.integers(1, m - 1, n); a = rng.uniform(0, 2 * np.pi, n); N = np.cos(a)[:, None] * NN[i] + np.sin(a)[:, None] * BB[i]; R = P[i] + rad[i][:, None] * N
    k = (N[:, 2] <= -.30) & (R[:, 1] > STUMP + .01); i, N, R = i[k], N[k], R[k]; w = t[i]
    out.append(locks(R, N, unit(np.gradient(P, axis=0))[i], .100, .026, np.stack([np.ones(len(R)), np.full(len(R), 9.), np.clip(w * 1.6, 0, 1)], 1), mix(IVORY, OCHRE, .35 * (.5 + .5 * np.cos(w * 2 * np.pi * 6))), lie=.76))
    rng = keep; return out
def ABDOMEN():
    AB = ws.spline([(1.50, 0), (1.35, -.03), (1.235, -.12), (1.19, -.26), (1.20, -.40)], 14); P = np.stack([0 * AB[:, 0], AB[:, 0], AB[:, 1]], 1); t = np.linspace(0, 1, len(P)); return P, t, .160 * np.sin(np.pi * np.clip(.34 + .62 * t, 0, 1))**.7 + .006
def leg_down():
    """A foreleg is looked at from half a metre when its foot lies on a hand: short fine hair between the long locks."""
    global rng; keep, rng = rng, np.random.default_rng(79); out = []
    for leg in (0, 2):
        P, _ = LEGS()[leg]; m = len(P); T_, NN, BB = frame(P); n = 520; u = .10 + .86 * rng.random(n); i = (u * (m - 1)).astype(int); a = rng.uniform(0, 2 * np.pi, n); N = np.cos(a)[:, None] * NN[i] + np.sin(a)[:, None] * BB[i]; R = P[i] + (P[np.minimum(i + 1, m - 1)] - P[i]) * rng.random((n, 1)) + N * LEG_R(u)[:, None]
        out.append(locks(R, N, T_[i] + (0, -.25, 0), np.interp(u, [0, .4, .8, 1], [.040, .032, .017, .010]), np.interp(u, [0, .5, 1], [.0095, .0075, .0045]), leg_bones(leg, i / (m - 1)), mix(mix(CREAM, IVORY, rng.random(n)), (.62, .36, .26), smooth(.55, .95, u)), lie=.84, wild=.10, clump=.12))
    rng = keep; return out
def LEG_R(u): return np.interp(u, [0, .22, .30, .52, .60, .80, .86, 1], [.034, .028, .019, .016, .012, .0095, .011, .005])
def leg_bones(leg, u):
    """The knee lies at .25 of the way, the ankle at .75; there the skin bends from one bone to the next."""
    u = np.asarray(u, float); b = 10 + 3 * leg; low = u > .5; return np.stack([np.where(low, b + 1., b), np.where(low, b + 2., b + 1.), np.where(low, smooth(.70, .80, u), smooth(.19, .31, u))], 1)
def LEGS():
    out = []; top = STUMP
    for s in (-1, 1):
        for K in ([(.105, 1.56, .115), (.225, 1.46, .245), (.200, 1.30, .275), (.150, top + .035, .225), (.140, top + .004, .270)], [(.150, 1.49, .03), (.315, 1.42, .125), (.305, 1.27, .165), (.225, top + .03, .100), (.232, top + .002, .150)]):
            P = np.array(K) * (s, 1, 1); P = np.vstack([np.linspace(P[i], P[i + 1], 9, endpoint=False) for i in range(4)] + [P[-1:]]); pad = np.pad(P, ((2, 2), (0, 0)), 'edge'); ker = np.ones(5) / 5
            out.append((np.stack([np.convolve(pad[:, a], ker, 'valid') for a in range(3)], 1), s))
    return out
def wing_fur(d=1.):
    """Long hair where a wing leaves the body, short further out, growing along the sheet."""
    parts = []
    for kind, n, reach in (('fore', int(1250 * d), .36), ('hind', int(520 * d), .27)):
        u = rng.random(n)**1.5 * reach; v = rng.random(n); g = FINE[kind]; q = g[(u * 559).astype(int), (v * 239).astype(int)]; r = np.hypot(q[:, 0], q[:, 1]); L = np.interp(r, [0, .15, .4, .62], [.13, .11, .060, .022]) * rng.uniform(.7, 1.2, n); W = np.interp(r, [0, .3, .6], [.017, .013, .007]) * rng.uniform(.7, 1.3, n)
        go = unit(q + (.12, .03) + rng.normal(0, .05, (n, 2))); si = np.stack([-go[:, 1], go[:, 0]], 1); face = np.where(rng.random(n) < .86, 1., -1.); rn = rng.random(n); V = []
        for t, w, h in ((0, .7, 0), (.5, 1, .30), (1, 0, .34)):
            for s in ((-1, 1) if t < 1 else (0,)): m = on_wing(kind, to_uv(kind, q + go * (L * t)[:, None] + si * (W * w * s * .5)[:, None]), face * (L * h * .55 + .002), 0, t, rn); V.append(m)
        k = 5; m = {a: np.stack([x[a] for x in V], 1).reshape(n * k, -1) for a in V[0]}; m['across'] = np.tile([0, 1, 0, 1, .5], n)[:, None]; m['index'] = (np.array([[0, 1, 2], [1, 3, 2], [2, 3, 4]])[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 3); parts.append(m)
    return both_sides(join(parts))

# ---------------------------------------------------------------- skin, legs, eyes, antennae
def solid(V, N, F, bone, color, rough=.8, occ=None):
    n = len(V); b = lambda a, k: np.broadcast_to(np.asarray(a, float), (n, k)); return {'position': V, 'normal': N, 'bone': b(bone, 3), 'color': b(color, 3), 'extra': np.stack([b(rough, 1)[:, 0] if np.ndim(rough) == 0 else rough, occ if occ is not None else occlusion(V, N)], 1), 'index': F}
def solids(k=1.):
    parts = []; nu, nv = int(13 * k), int(18 * k); under = np.array(GREY) * .62
    V, N, F = ball(T, TR * .97, nu, nv); parts.append(solid(V, N, F, (1, 1, 0), under))
    V, N, F = ball(H, HR * .97, nu, nv); parts.append(solid(V, N, F, (2, 2, 0), under))
    AB = ws.spline([(1.50, 0), (1.35, -.03), (1.235, -.12), (1.19, -.26), (1.20, -.40)], 4); P = np.stack([0 * AB[:, 0], AB[:, 0], AB[:, 1]], 1); t = np.linspace(0, 1, len(P)); V, N, F, u = tube(P, .155 * np.sin(np.pi * np.clip(.34 + .62 * t, 0, 1))**.7 + .004, 18); parts.append(solid(V, N, F, np.stack([0 * u + 1, 0 * u + 9, np.clip(u * 1.6, 0, 1)], 1), under))
    for leg, (P, s) in enumerate(LEGS()):
        V, N, F, u = tube(P, LEG_R(np.linspace(0, 1, len(P))), 10 if k == 1 else 6); parts.append(solid(V, N, F, leg_bones(leg, u), mix(np.array(GREY) * .62, (.30, .09, .08), smooth(.4, .9, u)), .45))
        for g in (-1, 1): e = P[-1]; V, N, F, u = tube(e + np.array([(0, .0006, -.004), (.0035 * g, .0010, .003), (.0062 * g, .0002, .0085), (.0076 * g, -.0022, .0130), (.0078 * g, -.0046, .0152)]), [.0036, .0033, .0025, .0014, .0004], 7 if k == 1 else 4); parts.append(solid(V, N, F, (12 + 3 * leg,) * 2 + (0,), mix((.30, .09, .08), (.13, .05, .04), u), .55))
    return join(parts)
def eyes():
    parts = []
    for s in (-1, 1):
        V, N, F = ball(H + EYE * (s, 1, 1), ER, 22, 32); V = np.asarray(V); parts.append(solid(V, N, F, (2, 2, 0), (.012, .006, .006), .1, np.ones(len(V))))
    return join(parts)
ANT = np.array([.050, .098, .045])
def antennae(nb=108, seg=5):
    """A shaft with two rows of barbs, combed forward into a shallow trough, like a fern."""
    shaft, barbs = [], []
    for si, s in enumerate((-1, 1)):
        sh = ws.spline([(0, 0), (.085, .135), (.215, .275), (.375, .370), (.535, .400)], 10); m = len(sh); u = np.linspace(0, 1, m)
        P = H + ANT * (s, 1, 1) + np.stack([sh[:, 0] * s, sh[:, 1], .06 * np.sin(u * 2.6) + .07 * u], 1); b0 = 3 + 3 * si
        def bones(x):
            x = np.asarray(x, float); hi = x > .42; return np.stack([np.where(hi, b0 + 1, b0), np.where(hi, b0 + 2, b0 + 1), np.where(hi, smooth(.42, .95, x), smooth(.05, .42, x))], 1).astype(float)
        V, N, F, uu = tube(P, np.interp(u, [0, .06, .15, 1], [.013, .010, .0066, .0018]), 6); shaft.append(solid(V, N, F, bones(uu), mix((.60, .43, .29), (.76, .64, .48), uu), .45, np.ones(len(V))))
        TT = unit(np.gradient(P, axis=0)); S = unit(np.cross(TT, np.array([0, -.15, 1.]))); Fw = np.cross(S, TT); Fw *= np.sign(Fw[:, 2:3])
        for j in range(nb):
            x = .055 + .935 * j / (nb - 1); q = x * (m - 1); i = min(int(q), m - 2); f = q - i; o = P[i] * (1 - f) + P[i + 1] * f; ln = (.128 * math.sin(math.pi * min(1, .10 + .87 * x))**.72 + .007) * rng.uniform(.95, 1.04)
            for w in (-1, 1):
                t = np.linspace(0, 1, seg); jit = rng.normal(0, .035, 3); d = S[i] * w * .86 + TT[i] * .46 + jit; be = TT[i] * .34 + Fw[i] * .42; C = o + ln * (t[:, None] * d + (t**2)[:, None] * be * .6); wd = np.interp(t, [0, .5, 1], [.0050, .0044, .0014]) * .5; al = unit(TT[i] * .95 + Fw[i] * .3)
                V = np.stack([C - al * wd[:, None], C + al * wd[:, None]], 1).reshape(-1, 3); nn = unit(np.cross(d, TT[i])); nn = nn * np.sign(nn[2] + 1e-6); F = grid_faces(seg, 2); n = len(V)
                barbs.append({'position': V, 'normal': np.broadcast_to(nn, (n, 3)), 'bone': np.broadcast_to(bones([x]), (n, 3)), 'color': np.broadcast_to(np.array((.96, .91, .82)) * rng.uniform(.82, 1.08), (n, 3)), 'extra': np.stack([np.repeat(t, 2), np.full(n, rng.random())], 1), 'index': F})
    return join(shaft), join(barbs)

# ---------------------------------------------------------------- her shadow, seen from the lamp
SHADOW = (-2.0, 2.0, 0., 2.9)
def shadow():
    """Four poses in four channels: how much light she lets through on a plane through her body."""
    S, x0, x1, y0, y1 = 4, *SHADOW; w, h = 256, 186; chan = []
    for p in (0, .33, .66, 1):
        im = Image.new('L', (w * S, h * S)); d = ImageDraw.Draw(im); to = lambda a: [((x - x0) / (x1 - x0) * w * S, (y1 - y) / (y1 - y0) * h * S) for x, y in a]
        for s in (-1, 1):
            for kind in ('hind', 'fore'):
                G = wing_map(kind, ws.grid(kind, 40, 12).reshape(-1, 2), p).reshape(40, 12, 3)[..., :2] * (s, 1)
                for i in range(39):
                    for j in range(11): d.polygon(to([G[i, j], G[i + 1, j], G[i + 1, j + 1], G[i, j + 1]]), fill=215)
        for c, r in ((T, TR * 1.25), (H, HR * 1.25), (np.array([0, 1.35, 0]), np.array([.2, .2, 0]))): a, b = to([(c[0] - r[0], c[1] + r[1]), (c[0] + r[0], c[1] - r[1])]); d.ellipse([a, b], fill=255)
        for s in (-1, 1):
            e = [(H[0] + (ANT[0] + x) * s, H[1] + ANT[1] + y) for x, y in ws.spline([(0, 0), (.085, .135), (.215, .275), (.375, .370), (.535, .400)], 8)]; d.line(to(e), fill=170, width=int(.15 / (x1 - x0) * w * S))
        d.rectangle([*to([(-.24, STUMP)])[0], *to([(.24, 0)])[0]], fill=255)
        chan.append(im.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.6)))
    return np.stack([np.asarray(c) for c in chan], -1)

def tight(m, keys):
    """Small number formats for what does not need more."""
    return {k: keys[k](m[k]) for k in keys}
f4 = lambda a: a.astype('f4'); f2 = lambda a: a.astype('f2'); n4 = lambda a: i8(four(a)); bn = lambda a: np.round(np.concatenate([a[:, :2] * 1., a[:, 2:3] * 255, 0 * a[:, :1]], 1)).astype('u1'); c4 = lambda a: u8(four(a))
if __name__ == '__main__':
    pack = Pack(); P, N = pose_table(); pack.block('poses', P.astype('f2')); pack.block('poseNormals', N.astype('f2')); pack.block('shadow', shadow())
    W = {'at': f4, 'off': f2, 'tex': lambda a: np.round(a * 65535).astype('u2')}
    def put(name, m, keys):
        if 'at' in m: m['tex'] = in_picture(m)
        pack.mesh(name, tight(m, keys), m['index'])
    SO = {'position': f4, 'normal': n4, 'bone': bn, 'color': c4, 'extra': lambda a: u8(a)}; FU = {'position': f4, 'normal': n4, 'tangent': n4, 'info': u8, 'bone': bn, 'tone': c4}
    ex = lambda a: u8(four(four(a)))
    SO['extra'] = ex
    put('sheet', sheet(50, 23), W); put('sheetLow', sheet(26, 10), W); put('veins', veins(), W); put('fringe', fringe(), W); put('wingFur', wing_fur(), {**W, 'across': lambda a: u8(np.repeat(a, 4, 1))})
    put('fur', body_fur(), FU); put('furLow', body_fur(.22), FU); WIDE = 1.45; put('furMid', body_fur(.45), FU); WIDE = 1.; put('wingFurMid', wing_fur(.5), {**W, 'across': lambda a: u8(np.repeat(a, 4, 1))}); put('solids', solids(), SO); put('solidsLow', solids(.6), SO); put('eyes', eyes(), SO)
    a, b = antennae(); put('shafts', a, SO); put('barbs', b, SO); import sys; import perch; me = sys.modules[__name__]; put('perch', perch.build(me), SO); put('perchLow', perch.build(me, True), SO); put('perchMoss', perch.moss(me), FU); pack.save(os.path.join(PUBLIC, 'moth.bin'))
