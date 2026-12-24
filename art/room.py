"""What the visitor could almost touch: rim, floor, stump, lily pads, ferns, moss. Writes public/room.bin and three stone pictures.
Each picture holds brightness (red), moss (green) and the slope of the surface (blue, alpha)."""
import math
import os
import sys
import numpy as np
from PIL import Image
import wingshape as ws
from shape import *
rng = np.random.default_rng(21)
POOL, RIM, HIGH, STUMP = 1.62, 1.93, .19, 1.13

# ---------------------------------------------------------------- pictures that tile
def lattice(shape, cells, seed):
    """Smooth noise that repeats: cells = how many bumps along each side."""
    g = np.random.default_rng(seed).random(cells); h, w = shape; y = np.arange(h) * cells[0] / h; x = np.arange(w) * cells[1] / w
    iy, ix = y.astype(int), x.astype(int); fy, fx = y - iy, x - ix; fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None]
    a = lambda j, i: g[(iy + j) % cells[0]][:, (ix + i) % cells[1]]
    return (a(0, 0) * (1 - fx) + a(0, 1) * fx) * (1 - fy) + (a(1, 0) * (1 - fx) + a(1, 1) * fx) * fy
def rough(shape, base, octaves, seed, gain=.55):
    out, amp, tot = 0, 1, 0
    for o in range(octaves):
        c = (min(base[0] * 2**o, shape[0]), min(base[1] * 2**o, shape[1])); out = out + amp * lattice(shape, c, seed + o); tot += amp; amp *= gain
    return out / tot
def save_picture(name, height, tone, moss, px_per_m, relief):
    """height in metres."""
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * .5 * px_per_m[0] * relief; gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * .5 * px_per_m[1] * relief; l = np.sqrt(gx * gx + gy * gy + 1)
    im = np.dstack([np.clip(tone, 0, 1), np.clip(moss, 0, 1), -gx / l * .5 + .5, -gy / l * .5 + .5]); Image.fromarray((im * 255).astype('u1')).save(f'{PUBLIC}/{name}.webp', quality=86, method=5, exact=True); print(name, round(os.path.getsize(f'{PUBLIC}/{name}.webp') / 1e6, 2), 'MB')
def stones():
    n = 1024; S = (n, n); y, x = np.mgrid[0:n, 0:n] / n * 2                  # two rows of two flagstones, .62 m each
    row = np.floor(y).astype(int); sx = (x + .5 * row) % 2; fx, fy = sx % 1, y % 1; wob = (rough(S, (8, 8), 3, 5) - .5) * .05
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) + wob; joint = 1 - smooth(.012, .040, edge); idx = row * 2 + np.floor(sx).astype(int); lift = np.array([0, .004, -.003, .002])[idx]; shade = np.array([.95, 1.1, .85, 1.02])[idx]
    big, fine = rough(S, (4, 4), 6, 11), rough(S, (64, 64), 4, 31); pits = smooth(.62, .75, rough(S, (32, 32), 3, 41)); moss = np.clip(joint * 1.3 * smooth(.38, .55, big) + smooth(.56, .70, big) * .8, 0, 1)
    save_picture('floor', (.012 * big + .0035 * fine - .004 * pits + lift) * (1 - joint) - .010 * joint + .006 * moss * fine, (.30 + .30 * big + .22 * fine - .22 * pits) * shade * (1 - .75 * joint), moss, (n / 1.24,) * 2, 1.0)
    big, fine = rough(S, (5, 5), 6, 61), rough(S, (72, 72), 4, 71); pits = smooth(.60, .74, rough(S, (30, 30), 3, 81)); moss = smooth(.52, .72, big)
    save_picture('stone', .014 * big + .004 * fine - .005 * pits, .34 + .30 * big + .24 * fine - .24 * pits, moss, (n / .8,) * 2, 1.0)
def bark_height(shape):
    long_ = rough(shape, (5, 26), 5, 101, .6); ridge = 1 - np.abs(long_ * 2 - 1) * 2.2; return np.clip(ridge, 0, 1), rough(shape, (10, 40), 5, 121)
def bark():
    S = (1024, 1024); ridge, fine = bark_height(S); y = np.linspace(1, 0, 1024)[:, None]; damp = rough(S, (4, 5), 5, 141); moss = np.clip(smooth(.50, .66, damp + .10 * (y > .82) + .10 * (y < .25)) + .8 * smooth(.86, .97, y + .1 * damp), 0, 1)
    save_picture('bark', .022 * ridge + .006 * fine + .006 * moss * fine, .10 + .50 * ridge * (.6 + .6 * fine) , moss, (1024 / 1.45, 1024 / 1.6), 1.0)

# ---------------------------------------------------------------- shapes. extra: air (0 deep in shade), sway, unused
def part(V, N, F, uv, color=(1, 1, 1), air=1., sway=0.):
    n = len(V); b = lambda a, k: np.broadcast_to(np.asarray(a, float).reshape(-1, k) if np.ndim(a) else np.full((1, k), a), (n, k)); return {'position': np.asarray(V), 'normal': N, 'uv': np.asarray(uv), 'color': b(color, 3), 'extra': np.concatenate([b(air, 1), b(sway, 1)], 1), 'index': F}
def rim():
    parts = []; k = 23
    for i in range(k):
        a0, a1 = 2 * math.pi * i / k + .003, 2 * math.pi * (i + 1) / k - .003; m = 7; a = np.linspace(a0, a1, m); h = HIGH + rng.uniform(-.014, .012); w = rng.uniform(-.012, .012, 2); b = .022
        pr = np.array([(POOL, -.35), (POOL, h - b), (POOL + b * .3, h - b * .3), (POOL + b, h), (RIM - b + w[0], h + w[1] * .4), (RIM - b * .3 + w[0], h - b * .3), (RIM + w[0], h - b), (RIM + w[0], -.02)]); d = unit(np.gradient(pr, axis=0)); nr = np.stack([-d[:, 1], d[:, 0]], 1)
        s, c = np.sin(a), np.cos(a); V = np.stack([pr[None, :, 0] * s[:, None], np.repeat(pr[None, :, 1], m, 0), pr[None, :, 0] * c[:, None]], -1).reshape(-1, 3); N = np.stack([nr[None, :, 0] * s[:, None], np.repeat(nr[None, :, 1], m, 0), nr[None, :, 0] * c[:, None]], -1).reshape(-1, 3)
        l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))]; uv = np.stack(np.broadcast_arrays((a * 1.78)[:, None] / .8 + i * .37, l[None] / .8 + i * .21), -1).reshape(-1, 2); air = np.tile(np.array([.10, .75, .95, 1, 1, .95, .75, .35]), m); parts.append(part(V, N, grid_faces(m, 8), uv, (rng.uniform(.8, 1.12),) * 3, air))
    return join(parts)
def floor():
    r = np.array([1.90, 1.97, 2.2, 2.6, 3.1, 3.8, 4.7, 5.8]); a = np.linspace(0, 2 * math.pi, 65); V = np.stack(np.broadcast_arrays(r[:, None] * np.sin(a), 0., r[:, None] * np.cos(a)), -1).reshape(-1, 3); path = np.exp(-(np.abs(V[:, 0]) / 1.2)**4) * (V[:, 2] > 0)
    # earth under the beds, stones where one walks
    earth = smooth(2.9, 3.5, np.repeat(r, 65)) * (1 - path); air = np.repeat(np.array([.35, .7, .95, .9, .8, .6, .45, .3]), 65); return part(V, np.tile([[0, 1., 0]], (len(V), 1)), grid_faces(len(r), 65)[:, ::-1], V[:, [0, 2]] / 1.24, np.stack([1 - .6 * earth, earth, earth], 1), np.maximum(air, .75 * path))
def value_noise(P, seed=0):
    h = lambda q: np.modf(np.abs(np.sin(q @ np.array([127.1, 311.7, 74.7]) + seed) * 43758.5453))[0]; i = np.floor(P); f = P - i; f = f * f * (3 - 2 * f); out = 0
    for c in np.ndindex(2, 2, 2): out = out + h(i + c) * np.prod(np.where(np.array(c) == 1, f, 1 - f), axis=-1)
    return out * 2 - 1
def stump_radius(a, y):
    c, s = np.cos(a), np.sin(a); root = .15 * np.exp(-np.maximum(0, y + .05) * 4.4) * (1 + .9 * np.cos(a * 5 + 1 + y)); P = np.stack([c * 5, s * 5, y * 1.4], -1); return .262 + root + .02 * np.sin(a * 3 + y * 2) + .030 * np.abs(value_noise(P)) - .012 + .016 * value_noise(P * 2.8, 3)
def stump():
    nu, nv = 40, 72; a = np.linspace(-math.pi, math.pi, nv + 1); parts = []; u = np.linspace(0, 1, nu)[:, None]; top = STUMP - .03 + .035 * value_noise(np.stack([np.cos(a) * 1.6, np.sin(a) * 1.6, 0 * a + 3], -1)) - .02 * np.cos(a); wall = np.clip(u / .84, 0, 1); q = 1 - np.clip((u - .84) / .16, 0, 1) * .985
    y = -.25 + (top + .25) * wall - .03 * (1 - q)**.5; r = stump_radius(np.broadcast_to(a, y.shape), y) * q; V = np.stack([r * np.sin(a), y, r * np.cos(a)], -1).reshape(-1, 3); F = grid_faces(nu, nv + 1); N = normals(V, F); N = N.reshape(nu, nv + 1, 3); e = unit(N[:, 0] + N[:, -1]); N[:, 0] = N[:, -1] = e; N = N.reshape(-1, 3)
    if (N * V * (1, 0, 1)).sum() < 0: N, F = -N, F[:, ::-1]
    uv = np.stack(np.broadcast_arrays(a / (2 * math.pi), 1 - (y + .25) / 1.45 - .1 * (1 - q)), -1).reshape(-1, 2); air = np.clip(.45 + .5 * (y / STUMP) + .25 * (1 - q), .2, 1); return part(V, N, F, uv, 1., np.broadcast_to(air, (nu, nv + 1)).reshape(-1, 1)), (V, N, y.reshape(-1))
GREEN, LIGHT, OLD = (.30, .47, .20), (.50, .62, .28), (.46, .42, .20)
def pads():
    parts = []; put = 0; places = []
    while put < 26:
        a, r = rng.uniform(0, 6.28), rng.uniform(.62, 1.50); s = rng.uniform(.06, .17); x, z = r * math.sin(a), r * math.cos(a)
        if math.hypot(x - .3, z - 1.75) < .30 or (abs(x) < .30 and z > .3) or any(math.hypot(x - p[0], z - p[1]) < (s + p[2]) * .9 for p in places): continue
        places.append((x, z, s)); put += 1; q = np.linspace(.16, 2 * math.pi - .16, 19); turn = rng.uniform(0, 6.28); R = s * (1 + .03 * np.sin(q * 5)); lift = .012 + .05 * s * np.clip(np.sin(q * 2 + turn), 0, 1)**3
        V = np.vstack([[x, .006, z], np.stack([x + .8 * R * np.cos(q + turn), 0 * q + .006, z + .8 * R * np.sin(q + turn)], 1), np.stack([x + R * np.cos(q + turn), lift, z + R * np.sin(q + turn)], 1)]); F = [[0, j + 2, j + 1] for j in range(18)] + [[1 + j, 2 + j, 20 + j] for j in range(18)] + [[2 + j, 21 + j, 20 + j] for j in range(18)]
        uv = np.vstack([[.5, .5], np.stack([.5 + .4 * np.cos(q), .5 + .4 * np.sin(q)], 1), np.stack([.5 + .5 * np.cos(q), .5 + .5 * np.sin(q)], 1)]); parts.append(part(V, np.tile([[0, 1., 0]], (len(V), 1)), np.array(F), uv, np.array(GREEN) * rng.uniform(.55, .9) + np.array(OLD) * rng.uniform(.05, .35), .9))
    for x, z, s in ((.86, .95, .125), (-.60, 1.22, .095), (-1.10, -.30, .11), (1.15, -.35, .10)):
        for ring, (k, el, ln) in enumerate(((9, 18, 1.), (8, 42, .88), (6, 64, .7))):
            for j in range(k):
                a = 2 * math.pi * (j + ring * .5) / k; u = np.linspace(0, 1, 5)[:, None]; v = np.array([-1., 0, 1.])[None]; e = math.radians(el) + u * .6; X = np.cumsum(np.cos(e), 0) / 5 * ln; Y = np.cumsum(np.sin(e), 0) / 5 * ln; W = .19 * np.sin(np.pi * np.clip(u, .06, .96)**.8) * v; P = np.stack([X + 0 * v, Y + 1.5 * W**2, W], -1).reshape(-1, 3) * s
                V = np.stack([x + P[:, 0] * math.cos(a) - P[:, 2] * math.sin(a), P[:, 1] + .012, z + P[:, 0] * math.sin(a) + P[:, 2] * math.cos(a)], 1); F = grid_faces(5, 3); parts.append(part(V, unit(normals(V, F) * np.sign(normals(V, F)[:, 1:2] + 1e-6)), F, np.tile([[.5, .02]], (15, 1)), (.96, .90, .88), np.repeat(.45 + .55 * u[:, 0], 3)))
    return parts
def frond(base, yaw, length, droop, pairs):
    """A fern leaf: a stem and two rows of narrow leaflets that hang a little."""
    u = np.linspace(0, 1, 12); a = np.radians(np.interp(u, [0, .35, 1], [76, 52, 50 - droop])); d = np.array([math.sin(yaw), 0, math.cos(yaw)]); side = np.array([d[2], 0, -d[0]]); C = np.cumsum(np.cos(a)) / 12 * length; Y = np.cumsum(np.sin(a)) / 12 * length; P = base + C[:, None] * d + Y[:, None] * np.array([0, 1., 0]); T = unit(np.gradient(P, axis=0)); up = np.cross(T, side); up *= np.sign(up[:, 1:2] + 1e-6)
    V, N, F, uv, sw, ai = [], [], [], [], [], []; o = 0; wd = length * .005
    V.append(np.stack([P - side * wd, P + side * wd], 1).reshape(-1, 3)); N.append(np.repeat(up, 2, 0)); F.append(grid_faces(12, 2)); uv.append(np.tile([[.5, .5]], (24, 1))); sw.append(np.repeat(u, 2)); ai.append(np.repeat(.3 + .7 * u, 2)); o = 24
    for j in range(pairs):
        q = .15 + .85 * j / pairs; f = q * 11; i = min(int(f), 10); f -= i; p = P[i] * (1 - f) + P[i + 1] * f; t, n = T[i], up[i]; ln = length * .25 * math.sin(math.pi * min(1, .22 + .78 * q))**.9 + .006; w = length * .024
        for s in (-1, 1):
            e = unit(side * s + t * .42 + rng.normal(0, .05, 3)); m = p + e * ln * .5 + n * ln * .02; tip = p + e * ln - n * ln * .20 + t * ln * .10; nn = unit(n + side * s * .25 + rng.normal(0, .12, 3))
            V.append(np.array([p - t * w * .5, p + t * w * .5, m - t * w * .55, m + t * w * .45, tip])); N.append(np.tile(nn, (5, 1))); F.append(np.array([[0, 1, 2], [1, 3, 2], [2, 3, 4]]) + o); uv.append(np.array([[.2, .1], [.8, .1], [.2, .5], [.8, .5], [.5, 1]])); sw.append(np.full(5, q)); ai.append(np.full(5, .3 + .7 * q)); o += 5
    c = np.array(GREEN) * rng.uniform(.65, 1.2) + (np.array(LIGHT) - GREEN) * rng.uniform(0, .6); return part(np.vstack(V), np.vstack(N), np.vstack(F), np.vstack(uv), c, np.concatenate(ai), np.concatenate(sw))
def blade(base, yaw, length, width, droop):
    nu, nv = 9, 5; u = np.linspace(0, 1, nu); a = np.radians(np.interp(u, [0, .4, 1], [74, 50, 48 - droop])); d = np.array([math.sin(yaw), 0, math.cos(yaw)]); side = np.array([d[2], 0, -d[0]]); st = .45 * length; C = st * .3 + np.cumsum(np.cos(a)) / nu * length; Y = st + np.cumsum(np.sin(a)) / nu * length; v = np.linspace(-1, 1, nv)
    P = base + C[:, None] * d + Y[:, None] * np.array([0, 1., 0]); w = width * np.sin(np.pi * np.clip(u, .02, .985)**.75)**.8; n = np.cross(unit(np.gradient(P, axis=0)), side); n *= np.sign(n[:, 1:2] + 1e-6); V = (P[:, None] + (w[:, None] * v)[..., None] * side + (.25 * np.abs(w[:, None] * v) + .012 * np.sin(u[:, None] * 30 + v * 3) * np.abs(v))[..., None] * n[:, None]).reshape(-1, 3); F = grid_faces(nu, nv); N = normals(V, F); N *= np.sign((N * np.repeat(n, nv, 0)).sum(1))[:, None]
    uv = np.stack(np.broadcast_arrays((v[None] + 1) / 2, u[:, None]), -1).reshape(-1, 2); SV, SN, SF, su = tube(along(np.array([base, base + d * st * .1 + (0, st * .55, 0), P[0], P[2]]), 6), np.linspace(.011, .005, 6) * length / .8, 5); c = np.array((.20, .31, .15)) * rng.uniform(.65, 1.15)
    return join([part(V, N, F, uv, c, np.repeat(.55 + .45 * u, nv), np.repeat(.4 + .6 * u, nv)), part(SV, SN, SF, np.tile([[.5, .5]], (len(SV), 1)), c * .8, .2 + .4 * su, su * .4)])
def greens():
    parts = pads()
    def fern(x, z, s, n, pairs, face=None):
        for i in range(n): parts.append(frond(np.array([x, 0., z]), (face + rng.uniform(-1.2, 1.2)) if face is not None else i / n * 6.28 + rng.uniform(-.3, .3), s * rng.uniform(.7, 1.1), rng.uniform(60, 115), pairs))
    for a in np.linspace(0, 2 * math.pi, 19)[:-1] + .1:
        if math.cos(a) > .72: continue                                     # where the visitor stands
        r = rng.uniform(2.02, 2.25); fern(r * math.sin(a), r * math.cos(a), rng.uniform(.34, .60), 5, 12)
    fern(1.42, 2.55, .78, 8, 16); fern(-1.50, 2.40, .72, 8, 16); fern(-2.1, 3.1, .95, 7, 16); fern(1.9, 3.3, .8, 6, 14)
    for x, z, n, s in ((1.95, 2.0, 6, 1.15), (-2.15, 1.75, 6, 1.25), (-1.75, 3.7, 5, 1.2), (2.5, 1.2, 4, 1.3)):
        for i in range(n): parts.append(blade(np.array([x, 0., z]), i / n * 6.28 + rng.uniform(-.4, .4), s * rng.uniform(.7, 1.05), .17 * s, rng.uniform(55, 110)))
    return join(parts)
def moss(stump_points):
    """Real tufts where the light grazes: the top of the stump, some of its bark, the joints of the rim."""
    sys.argv = ['room']; import moth
    V, N, y = stump_points; k = (y > STUMP - .16) | ((y > .05) & (value_noise(V * 5.5) > .25)); w = np.where(y > STUMP - .16, 2.2, 1.) * k; i = rng.choice(len(V), 900, p=w / w.sum()); R = V[i] + rng.normal(0, .012, (900, 3)) * (1, .6, 1)
    a = rng.uniform(0, 2 * math.pi, 420); r = np.where(rng.random(420) < .5, RIM - .01, POOL + .02) + rng.normal(0, .012, 420); R2 = np.stack([r * np.sin(a), HIGH + rng.normal(-.01, .008, 420), r * np.cos(a)], 1); R = np.vstack([R, R2]); NN = np.vstack([N[i], np.tile([[0, 1., 0]], (420, 1))])
    m = moth.locks(R, NN, np.tile([[0, -1., .2]], (len(R), 1)) + rng.normal(0, .6, (len(R), 3)), np.r_[np.full(900, .040), np.full(420, .026)], .013, (0, 0, 0), np.array([.40, .47, .17]) * rng.uniform(.7, 1.2, (len(R), 1)), lie=.45, wild=.4); m['info'][:, 3] = .9; return m, moth
if __name__ == '__main__':
    stones(); bark(); pack = Pack(); st, pts = stump()
    K = {'position': lambda a: a.astype('f4'), 'normal': lambda a: i8(four(a)), 'uv': lambda a: a.astype('f2'), 'color': lambda a: u8(four(a)), 'extra': lambda a: u8(four(four(a)))}
    for name, m in (('rim', rim()), ('floor', floor()), ('stump', st), ('greens', greens())): pack.mesh(name, {k: K[k](m[k]) for k in K}, m['index'])
    m, moth = moss(pts); FU = {'position': moth.f4, 'normal': moth.n4, 'tangent': moth.n4, 'info': u8, 'bone': moth.bn, 'tone': moth.c4}; pack.mesh('moss', moth.tight(m, FU), m['index']); pack.save(os.path.join(PUBLIC, 'room.bin'))
