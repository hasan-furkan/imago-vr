"""What she comes down on: an old iron plant stand on the rim of the pool, left of the visitor. Its pot is long gone, ivy and
moss have it now. Its own random numbers, so that nothing else in moth.bin changes with it."""
import numpy as np
import wingshape as ws
from shape import *
CENTRE = np.array([-.4358, .813, 1.5082]); HOOP = .246    # src/moth/places.ts: her four feet lie on this ring
FOOT = np.array([-.477, .185, 1.652])
HUB = np.array([-.445, .52, 1.533])
IVY, DRY = np.array([(.12, .20, .10), (.18, .27, .13)]), np.array([(.22, .17, .10), (.16, .115, .08)])

def lines():
    a = np.linspace(0, 2 * np.pi, 57); ring = CENTRE + np.stack([HOOP * np.sin(a), .0030 * np.sin(a * 2 + 1), HOOP * np.cos(a)], 1); arms = []
    for k in range(3):
        b = .95 + k * 2 * np.pi / 3; o = np.array([np.sin(b), 0, np.cos(b)]); e = CENTRE + o * HOOP; flat = HUB * (1, 0, 1)
        arms.append((o, ws.spline([HUB, HUB + o * .055 + (0, .045, 0), flat + o * .155 + (0, CENTRE[1] - .193, 0), e * (1, 0, 1) - o * .030 + (0, CENTRE[1] - .093, 0), e - (0, .008, 0)], 4)))
    stem = ws.spline([FOOT, FOOT + (.003, .10, -.004), FOOT + (.010, .22, -.03), HUB + (-.008, -.13, .055), HUB + (0, -.03, .006), HUB + (0, .012, 0)], 5)
    return ring, arms, stem

def build(m, light=False):
    """m: the module moth. light: the picture in the water."""
    rng = np.random.default_rng(77); parts = []; ring, arms, stem = lines()
    def grain(V): return .5 + .5 * np.sin(V[:, 0] * 83 + V[:, 1] * 61 + 2 * np.sin(V[:, 2] * 47)) * np.sin(V[:, 2] * 71 - V[:, 1] * 39 + 1.7 * np.sin(V[:, 0] * 53))
    def rod(P, R, n=8):
        P = np.asarray(P, float); lump = 1 + .10 * np.sin(np.arange(len(P)) * 1.9) * np.sin(np.arange(len(P)) * .73); V, N, F, u = tube(P, np.broadcast_to(R, (len(P),)) * lump, n if not light else 4)
        rust = np.clip(grain(V) + rng.normal(0, .16, len(V)), 0, 1); c = m.mix((.095, .085, .080), (.185, .130, .098), rust)
        # moss creeps over whatever looks up
        green = smooth(.05, .95, N[:, 1] + .75 * grain(V * 1.7 + 3)) * .85; c = c * (1 - green[:, None]) + np.array((.155, .20, .085)) * green[:, None]; parts.append(m.solid(V, N, F, (0, 0, 0), c, .97, np.clip(.35 + V[:, 1] * .8, .3, 1)))
    rod(ring[::2] if light else ring, .0115, 7)
    for o, P in arms:
        rod(P, np.interp(np.linspace(0, 1, len(P)), [0, .6, 1], [.0105, .0085, .0075]), 6)
        if light: continue
        t = np.linspace(0, 4.6, 10)[:, None]; c = HUB * (1, 0, 1) + o * .118 + (0, CENTRE[1] - .138, 0); rod(c + (o * np.cos(t + 5.2) + np.array([0, 1., 0]) * np.sin(t + 5.2)) * (.040 - .006 * t), np.linspace(.0062, .0040, 10), 5)
    rod(stem, .0135, 7)
    for h, r in ((0, .021), (-.032, .017)): rod(np.stack([HUB + (0, h - .009, .003), HUB + (0, h, .002), HUB + (0, h + .009, 0)]), [.012, r, .012])
    V, N, F, _ = lathe([(.001, .030), (.018, .030), (.030, .018), (.062, .012), (.070, .004), (.070, -.012)], 14); g = grain(V + FOOT)[:, None]; parts.append(m.solid(V + FOOT * (1, 0, 1) + (0, .190, 0), N, F, (0, 0, 0), (1 - g) * (.19, .14, .115) + g * (.36, .27, .15), .85, np.full(len(V), .8)))
    # ivy: up the stem, along an arm, round half the ring, and one end hangs down
    def leaf(p, out, size, tone):
        out = unit(out + rng.normal(0, .35, 3)); down = unit(np.array([0, -1., 0]) + out * .5 + rng.normal(0, .35, 3)); side = unit(np.cross(down, out)); n = np.cross(side, down); n *= np.sign(n @ out)
        O = np.array([(0, 0), (.50, .15), (.24, .45), (0, 1.0), (-.24, .45), (-.50, .15)]); mid = np.array([[0, .38]]); Q = np.vstack([mid, O]) * size
        V = p + Q[:, :1] * side + Q[:, 1:] * down + (np.abs(Q[:, :1]) * .45 - np.maximum(0, Q[:, 1:] / size - .5)**2 * size * .5) * n; F = np.array([[0, i, i % 6 + 1] for i in range(1, 7)])
        shade = np.r_[1.25, np.full(6, .92)][:, None]; parts.append(m.solid(V, np.tile(unit(n + 0 * V[0]), (7, 1)), F, (0, 0, 0), np.clip(tone * shade, 0, 1), .97, np.clip(.45 + V[:, 1] * .6, .3, 1)))
    P = stem; w = np.linspace(0, 1, len(P)) * 17; T, N1, B1 = frame(P); vine = P + (np.cos(w)[:, None] * N1 + np.sin(w)[:, None] * B1) * .020
    arm = arms[1][1]; w = np.linspace(0, 1, len(arm)) * 9 + 17; T, N1, B1 = frame(arm); vine2 = arm + (np.cos(w)[:, None] * N1 + np.sin(w)[:, None] * B1) * .016
    a = np.linspace(.95 + 2 * np.pi / 3, .95 + 2 * np.pi / 3 + 3.3, 60); r = HOOP + .014 + .005 * np.sin(a * 13); vine3 = CENTRE + np.stack([r * np.sin(a), -.012 + .008 * np.cos(a * 17), r * np.cos(a)], 1)
    e = vine3[-1]; hang = e + np.stack([np.sin(np.linspace(0, 5, 18)) * .014 - np.linspace(0, .03, 18), -np.linspace(0, .27, 18), np.cos(np.linspace(0, 4, 18)) * .012 - .012], 1)
    for V_, k, big in ((vine, 15, 1.), (vine2, 11, .85), (vine3, 34, .85), (hang, 11, .9)):
        if not light: rod(V_[::2], .0032, 4)
        else: k = k // 3
        for x in np.linspace(.04, .98, k):
            i = min(int(x * (len(V_) - 1)), len(V_) - 1); p = V_[i]; o = p - (CENTRE if V_ is vine3 or V_ is hang else np.array([HUB[0], p[1], HUB[2]])); o[1] = 0; o = unit(o + rng.normal(0, .012, 3))
            pal = DRY if rng.random() < .42 else IVY; leaf(p + o * .006, o, rng.uniform(.036, .072) * big, pal[0] + (pal[1] - pal[0]) * rng.random())
    return join(parts)

def moss(m):
    """Tufts on what looks up: here and there on the ring, on the hub, round the foot."""
    keep = m.rng; m.rng = rng = np.random.default_rng(78); ring, arms, stem = lines()
    try:
        a = np.concatenate([rng.normal(c, .20, 46) for c in (.5, 2.35, 3.6, 5.2)]); r = HOOP + rng.normal(0, .007, len(a)); R = [CENTRE + np.stack([r * np.sin(a), np.full(len(a), .007), r * np.cos(a)], 1)]
        b = rng.uniform(0, 2 * np.pi, 90); r = rng.uniform(.012, .075, 90); R.append(FOOT * (1, 0, 1) + np.stack([r * np.sin(b), .205 - .16 * r, r * np.cos(b)], 1)); i = rng.integers(0, len(stem), 60); R.append(stem[i] + rng.normal(0, .008, (60, 3))); R = np.vstack(R); n = len(R)
        out = m.locks(R, np.tile([[0, 1., 0]], (n, 1)) + rng.normal(0, .35, (n, 3)), np.tile([[0, -1., .2]], (n, 1)) + rng.normal(0, .6, (n, 3)), np.r_[np.full(n - 150, .020), np.full(150, .027)], .010, (0, 0, 0), np.array([.27, .33, .13]) * rng.uniform(.65, 1.15, (n, 1)), lie=.45, wild=.4); out['info'][:, 3] = .9; return out
    finally: m.rng = keep
