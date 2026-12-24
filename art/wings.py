"""Paints the wings: public/wing-color.webp (colour, and in alpha how much light comes through) and public/wing-normal.webp
(normal, and in blue how much the scales shine). Fore wing above, hind wing below, turned by a quarter."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import wingshape as ws
from moth import VEINS, PUBLIC
from atlas import PPM, SIZE, ROW
rng = np.random.default_rng(4); K = 2; PX = PPM

def blur(a, r):
    k = int(r * 3) + 1; g = np.exp(-.5 * (np.arange(-k, k + 1) / r)**2); g /= g.sum(); a = np.asarray(a, 'f4')
    for ax in (0, 1):
        pad = np.pad(a, [(k, k) if i == ax else (0, 0) for i in (0, 1)], 'edge'); a = sum(w * np.take(pad, range(i, i + a.shape[ax]), ax) for i, w in enumerate(g))
    return a
def noise(h, w, cell, octaves=4):
    out = np.zeros((h, w)); amp, tot = 1, 0
    for _ in range(octaves):
        g = rng.random((max(2, int(h / cell) + 2), max(2, int(w / cell) + 2))).astype('f4'); out += amp * np.asarray(Image.fromarray(g).resize((w, h), Image.BICUBIC)); tot += amp; amp *= .5; cell = max(1.5, cell / 2)
    return out / tot
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, m): return a * (1 - m[..., None]) + np.asarray(b) * m[..., None]
def away(curve, X, Z):
    s = 6; xs, zs = X[::s, ::s], Z[::s, ::s]; d = np.full(xs.shape, 9.)
    for p in ws.resample(curve, 260): d = np.minimum(d, np.hypot(xs - p[0], zs - p[1]))
    return np.asarray(Image.fromarray(d.astype('f4')).resize(X.shape[::-1], Image.BICUBIC))

def paint(kind):
    fore = kind == 'fore'; x0, x1, z0, z1 = ws.BOX[kind]; w, h = int(round((x1 - x0) * PX)), int(round((z1 - z0) * PX))
    X, Z = np.meshgrid(np.linspace(x0, x1, w), np.linspace(z1, z0, h)); r = np.hypot(X, Z); up = kind.upper()
    dl, dt = away(getattr(ws, up + '_LEAD'), X, Z), away(getattr(ws, up + '_TRAIL'), X, Z); wob = noise(h, w, 170) - .5; fine = noise(h, w, 4, 2); mid = noise(h, w, 30, 3) - .5
    # scales lie in rows away from the hinge
    a = np.arctan2(Z + .02, X + .12); sw = 1100; st = rng.random((40, sw)).astype('f4') * .5 + rng.random((1, sw)).astype('f4') * .5
    streak = blur(st[(r / 2 * 39).clip(0, 39).astype(int), ((a + 1.8) / 3 * (sw - 1)).clip(0, sw - 1).astype(int)], 1.0)
    rows = .5 + .5 * np.sin(r * PX * 2 * np.pi / 7 + mid * 9)
    ivory, mint, deep = (.90, .89, .80), (.62, .79, .69), (.32, .54, .49)
    c = np.ones((h, w, 3)) * np.array(ivory); c = mix(c, mint, ss(.12, .70, r + wob * .4)); c = mix(c, deep, (.62 * ss(.55, 1.6, r + wob * .7) if fore else .6 * ss(.5, 1.35, r + wob * .6)))
    c = mix(c, (.93, .90, .74), .65 * ss(.055, .0, dt + wob * .05))
    if fore:
        for off, k, wd in ((.165, .70, .011), (.21, .38, .020)): c = mix(c, (.36, .22, .20), k * ss(wd, 0, np.abs(dt - off - .018 * np.sin(Z * 34) - wob * .06)) * ss(.70, .95, X - .1 * Z))
        c = mix(c, (.80, .52, .50), .85 * ss(.066, .036, dl + wob * .02) * ss(0, .1, X)); c = mix(c, (.27, .040, .085), ss(.044, .024, dl + wob * .012))
    else:
        c = mix(c, (.80, .55, .50), .60 * ss(1.0, 1.45, -Z + wob * .2))
        for off, k, wd in ((.095, .65, .009), (.13, .32, .016)): c = mix(c, (.36, .22, .20), k * ss(wd, 0, np.abs(np.minimum(dl, dt) - off - .012 * np.sin(Z * 40 + X * 20) - wob * .05)) * ss(.45, .7, r) * ss(1.05, .85, -Z))
    # veins, and the finer net between them
    im = Image.new('L', (w * K, h * K)); d = ImageDraw.Draw(im); P = lambda q: ((q[0] - x0) * PX * K, (z1 - q[1]) * PX * K); net = Image.new('L', (w * K, h * K)); dn = ImageDraw.Draw(net); C = [ws.spline(p, 40) for p, _ in VEINS[kind]]
    for c_, (_, k) in zip(C, VEINS[kind]): d.line([P(q) for q in c_], fill=255, width=max(3, int(.0105 * k * PX * K)), joint='curve')
    for c_ in C:                                   # side veins leave at a slant and lose themselves
        c_ = ws.resample(c_, 60); t = np.gradient(c_, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
        for i in range(4, 58, 3):
            for s in (-1, 1):
                o = np.array([-t[i, 1], t[i, 0]]) * s; e = c_[i] + (o * .8 + t[i] * .75) * rng.uniform(.025, .060); dn.line([P(c_[i]), P((c_[i] + e) / 2 + t[i] * .004), P(e)], fill=int(rng.uniform(70, 170)), width=3)
    small = lambda i, b: blur(np.asarray(i.resize((w, h), Image.LANCZOS), 'f4') / 255, b)
    vein, halo, web = small(im, .7), small(im, 9), small(net, .8)
    c = mix(c, (.93, .90, .72), .45 * np.clip(halo * 1.5, 0, 1)); c = mix(c, (.44, .30, .17), .80 * vein); c = mix(c, (.45, .42, .28), .34 * web)
    ex, ez = (X - .74, Z - .155) if fore else (X - .48, Z + .36); q = .5 if fore else -.6; A, B = ex * np.cos(q) + ez * np.sin(q), -ex * np.sin(q) + ez * np.cos(q); R = np.hypot(A / 1.25, B) * (1 if fore else .92) + (fine - .5) * .004
    c = mix(c, (.95, .90, .72), .8 * ss(.115, .085, R)); c = mix(c, (.13, .025, .05), ss(.086, .080, R)); c = mix(c, (.62, .22, .25), ss(.070, .062, R + .018 * ss(-.05, .07, B))); c = mix(c, (.90, .66, .26), ss(.052, .046, R)); c = mix(c, (.08, .035, .04), ss(.036, .032, R))
    window = ss(.022, .018, np.hypot(A / 1.9, B)); c = mix(c, (.70, .80, .72), window); c = mix(c, (.75, .82, .86), .75 * ss(.074, .070, R) * ss(.058, .064, R) * ss(.015, .05, B))
    c *= (.74 + .30 * streak + .24 * fine)[..., None]; c *= (.94 + .34 * wob + .22 * mid)[..., None]
    # she is one night old, but not flawless: rubbed places where the scales are thin
    worn = ss(.05, .42, mid + .6 * wob) * ss(.35, .8, r) * .22 * ss(.05, .09, dl); c = mix(c, (.62, .58, .42), worn)
    through = np.clip(.60 + .25 * streak - .55 * vein - .16 * web + .4 * worn - .35 * ss(.086, .080, R) * ss(.028, .036, R), 0, 1); through = np.where(window > .5, 1, through); through *= 1 - .85 * ss(.044, .024, dl) * (1 if fore else .3); through *= .55 + .45 * ss(.05, .5, r)
    cells = -blur(np.clip(halo * 1.5, 0, 1), 14) * .0; hgt = 2.6 * vein + 1.5 * halo + .8 * web + .75 * streak + .32 * rows + .35 * fine + 6 * blur(mid, 6) + cells
    gy, gx = np.gradient(hgt); s = .42; nx, ny = -gx * s, gy * s; l = np.sqrt(nx**2 + ny**2 + 1); shine = np.clip(.35 + .5 * streak + .3 * (fine - .5) - .3 * vein, 0, 1) * (1 - .5 * worn)
    return np.dstack([np.clip(c, 0, 1), np.clip(through, .02, 1)]), np.dstack([nx / l * .5 + .5, ny / l * .5 + .5, shine])

if __name__ == '__main__':
    out = np.zeros((SIZE, SIZE, 4)); out[..., 3] = .5; nor = np.zeros((SIZE, SIZE, 3)) + .5
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(2) as pool: both = list(pool.map(paint, ('fore', 'hind')))
    for i, (c, n) in enumerate(both):
        if i: c, n = np.rot90(c), np.rot90(n)
        h, w = min(c.shape[0], ROW), min(c.shape[1], SIZE); out[i * ROW:i * ROW + h, :w] = c[:h, :w]; nor[i * ROW:i * ROW + h, :w] = n[:h, :w]
    Image.fromarray((out * 255).astype('u1')).save(f'{PUBLIC}/wing-color.webp', quality=88, method=6, exact=True); Image.fromarray((nor * 255).astype('u1')).save(f'{PUBLIC}/wing-normal.webp', quality=88, method=6)
    os.makedirs(f'{PUBLIC}/../reports', exist_ok=True); Image.fromarray((out[..., :3] * 255).astype('u1')).resize((1024, 1024)).save(f'{PUBLIC}/../reports/wing-atlas.jpg'); print('wings', [round(os.path.getsize(f'{PUBLIC}/{f}') / 1e6, 2) for f in ('wing-color.webp', 'wing-normal.webp')], 'MB')
