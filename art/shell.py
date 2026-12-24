"""From the renders of cubes.py to what the page loads. Two steps:
blender -b --python-exit-code 1 --python art/shell.py -- read <folder>     EXR to plain numbers (Blender brings the reader)
python art/shell.py pack <folder> <night size> <paint size> <slope size>                 pictures and the shell they are thrown on
python art/shell.py moon <folder> <size> <tint size>      the open roof (cubes.py ... moon): brightness into the fourth channel of night-*.webp, colour into roof/tint-*.webp"""
import os
import sys
import numpy as np
FACES = ['px_right', 'nx_left', 'py_up', 'pz_front', 'nz_back']
EYE = np.array([0, 1.62, 2.25])
PUBLIC_ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')

def read(folder):
    import OpenImageIO as oiio
    for f in FACES:
        i = oiio.ImageInput.open(f'{folder}/{f}.exr'); found = {}; k = 0
        while i.seek_subimage(k, 0):
            s = i.spec(); a = np.asarray(i.read_image(k, 0, 0, s.nchannels, 'float')).reshape(s.height, s.width, s.nchannels)
            for c, n in enumerate(s.channelnames): found[n if '.' in n else f'{s.getattribute("name")}.{n}'] = a[..., c]
            k += 1
        i.close(); pick = lambda p, ch: np.dstack([next(v for n, v in found.items() if p in n and n.endswith('.' + c)) for c in ch])
        if f == FACES[0]: print(sorted(found))
        np.savez(f'{folder}/{f}.npz', night=pick('Combined', 'RGB'), paint=pick('Diffuse Color' if any('Diffuse Color' in n for n in found) else 'DiffCol', 'RGB'), normal=pick('Normal', 'XYZ'), place=pick('Position', 'XYZ'))

def pack(folder, night, paint, slope):
    from PIL import Image, ImageFilter
    from shape import Pack, PUBLIC, i8, four, unit, grid_faces
    here = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)      # Blender's axes to the page's
    def small(a, n):
        if a.shape[0] % n: return np.dstack([np.asarray(Image.fromarray(a[..., c].astype('f4')).resize((n, n), Image.HAMMING)) for c in range(a.shape[2])])
        k = a.shape[0] // n; return a[:n * k, :n * k].reshape(n, k, n, k, -1).mean((1, 3)) if k > 1 else a
    pk = Pack(); V, F, o = [], [], 0; G = 29; sm, ct = np.zeros((90, 180)), np.zeros((90, 180))
    AX = {'pz_front': ((0, 0, -1), (0, 1, 0)), 'px_right': ((1, 0, 0), (0, 1, 0)), 'nx_left': ((-1, 0, 0), (0, 1, 0)), 'nz_back': ((0, 0, 1), (0, 1, 0)), 'py_up': ((0, 1, 0), (0, 0, -1))}
    for k, f in enumerate(FACES):
        d = np.load(f'{folder}/{f}.npz'); fw, up = (np.array(x, float) for x in AX[f]); si = np.cross(fw, up)
        d = {n: (np.rot90(d[n], 2) if f == 'py_up' else d[n]) for n in ('night', 'paint', 'normal', 'place')}
        P = here(d['place']); N = here(d['normal']); n = P.shape[0]; dist = np.linalg.norm(P - EYE, axis=-1); empty = (np.abs(d['place']).sum(-1) < 1e-6) | (dist > 30); 
        # beyond the glass everything is far; the shell itself ends at the wall
        t = (np.arange(n) + .5) / n * 2 - 1; D = fw + t[None, :, None] * si - t[:, None, None] * up; D = unit(D); wall = wall_at(D); near = np.where(empty, wall, np.minimum(dist, wall))
        raw = d['night']; light = raw.mean(-1); behind = np.clip((D[..., 2] + .05) / .35, 0, 1); calm = np.median(light[behind > .5]) * 1.6 if (behind > .5).any() else 1.
        raw = raw * (1 - behind[..., None] * (1 - np.minimum(1, calm / np.maximum(light, 1e-6))[..., None])); im = np.clip(small(raw, night), 0, None); im = np.clip(im * 1.0, 0, 1)**(1 / 2.2); Image.fromarray((im * 255 + np.random.default_rng(k).random(im.shape[:2])[..., None]).clip(0, 255).astype('u1')).save(f'{PUBLIC}/house/night-{k}.webp', quality=84, method=5)
        inside = (dist < wall + .4) & ~empty; pa = np.clip(d['paint'], 0, 1); at_wall = (dist > wall - .35) | empty; lum = pa.mean(-1); grey = pa.max(-1) - pa.min(-1) < .10
        P2 = EYE + D * wall[..., None]; glass = at_wall & ((grey & (lum > .13)) | (dist > wall + .4) | empty) & (P2[..., 1] > .70); film = .002 + .055 * dirt(P2)**2.2
        # single dots of leaf and rust on a pane sparkle in the headset; behind the visitor the panes keep their own darkness
        part = at_wall & (P2[..., 1] > .70) & ~glass; core = np.asarray(Image.fromarray(part.astype('u1') * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(9))) > 0; glass = glass | (part & ~core)
        pa = np.where(glass[..., None], film[..., None] * np.array([.9, 1, .95]), np.where(inside[..., None], pa, 0)); inside = inside & ~glass; c = small(pa, paint)**(1 / 2.2); nn = np.where(inside[..., None], N, -D); nn = nn * np.where((nn * D).sum(-1) > 0, -1, 1)[..., None]; nn = unit(small(nn, slope)); far = small((1 / np.clip(near, .5, 12))[..., None], paint)[..., 0]
        a = np.dstack([c, np.clip(far / 1.0, 0, 1)]); Image.fromarray((a * 255).astype('u1')).save(f'{PUBLIC}/house/paint-{k}.webp', quality=82, method=5, exact=True); Image.fromarray(((nn * .5 + .5) * 255).astype('u1')).save(f'{PUBLIC}/house/slope-{k}.webp', quality=82, method=5)
        # into one round map of distances, so that neighbouring pictures agree at their edges
        k_ = max(1, n // 256); d_ = D[::k_, ::k_].reshape(-1, 3); az = (np.arctan2(d_[:, 0], d_[:, 2]) / (2 * np.pi) % 1 * 180).astype(int) % 180; el = ((np.arcsin(d_[:, 1]) / np.pi + .5) * 90).astype(int).clip(0, 89); np.add.at(sm, (el, az), 1 / near[::k_, ::k_].reshape(-1)); np.add.at(ct, (el, az), 1)
    e_, a_ = (np.arange(90) + .5) / 90 * np.pi - np.pi / 2, (np.arange(180) + .5) / 180 * 2 * np.pi; W_ = np.stack(np.broadcast_arrays(np.cos(e_)[:, None] * np.sin(a_), np.sin(e_)[:, None], np.cos(e_)[:, None] * np.cos(a_)), -1); M = np.where(ct > 0, sm / np.maximum(ct, 1), 1 / np.maximum(wall_at(W_), .5))
    for _ in range(3): M = (np.roll(M, 1, 1) + M * 2 + np.roll(M, -1, 1)) / 4; Q = np.pad(M, ((1, 1), (0, 0)), 'edge'); M = (Q[:-2] + 2 * M + Q[2:]) / 4
    for f in FACES:                             # a shell that follows what stands before the wall, so that both eyes see its depth
        fw, up = (np.array(x, float) for x in AX[f]); si = np.cross(fw, up); g = np.linspace(-1, 1, G); dn = unit(fw + g[None, :, None] * si - g[:, None, None] * up); x = np.arctan2(dn[..., 0], dn[..., 2]) / (2 * np.pi) % 1 * 180 - .5; y = ((np.arcsin(dn[..., 1]) / np.pi + .5) * 90 - .5).clip(0, 88.999); i, j = np.floor(x).astype(int), y.astype(int); u, v = x - i, y - j; at = lambda r, c: M[r, c % 180]
        near = 1 / ((at(j, i) * (1 - u) + at(j, i + 1) * u) * (1 - v) + (at(j + 1, i) * (1 - u) + at(j + 1, i + 1) * u) * v); V.append((EYE + dn * near[..., None]).reshape(-1, 3)); F.append(grid_faces(G, G) + o); o += G * G
    V = np.vstack(V); pk.mesh('shell', {'position': V.astype('f4')}, np.vstack(F)); pk.save(f'{PUBLIC}/house/shell.bin'); print('house', round(sum(os.path.getsize(f'{PUBLIC}/house/{x}') for x in os.listdir(f'{PUBLIC}/house')) / 1e6, 2), 'MB')

def chunks(b):
    """The parts of a WebP file."""
    i = 12
    while i < len(b): n = int.from_bytes(b[i + 4:i + 8], 'little'); yield b[i:i + 4], b[i + 8:i + 8 + n]; i += 8 + n + n % 2
def moon(folder, size, tint):
    """The colours of night-*.webp keep their very bytes; only a channel is put beside them. So the closed house stays what it was."""
    import io
    from PIL import Image
    os.makedirs(f'{PUBLIC_}/roof', exist_ok=True); total = 0
    for k, f in enumerate(FACES):
        raw = np.load(f'{folder}/{f}.npz')['night'].astype('f4'); raw = np.rot90(raw, 2) if f == 'py_up' else raw; raw = np.clip(raw, 0, .6); lum = raw.mean(-1); n = raw.shape[0]
        def small(a, m): return np.asarray(Image.fromarray(np.ascontiguousarray(a)).resize((m, m), Image.BOX if n % m == 0 else Image.HAMMING))
        a = np.clip(small(lum, size) * 1.9, 0, 1)**(1 / 2.2); a = (a * 255 + .5).astype('u1')
        out = io.BytesIO(); Image.fromarray(np.dstack([np.zeros((size, size, 3), 'u1'), a])).save(out, 'WEBP', quality=1, alpha_quality=100, method=4, exact=True); alpha = dict(chunks(out.getvalue()))[b'ALPH']
        p = f'{PUBLIC_}/house/night-{k}.webp'; night = dict(chunks(open(p, 'rb').read()))[b'VP8 ']; assert Image.open(p).size == (size, size)
        put = lambda name, d: name + len(d).to_bytes(4, 'little') + d + bytes(len(d) % 2); body = b'WEBP' + put(b'VP8X', bytes([16, 0, 0, 0]) + (size - 1).to_bytes(3, 'little') * 2) + put(b'ALPH', alpha) + put(b'VP8 ', night)
        open(p, 'wb').write(b'RIFF' + len(body).to_bytes(4, 'little') + body)
        c = np.dstack([small(raw[..., i], tint) for i in range(3)]) / np.maximum(small(lum, tint), 1e-4)[..., None]; Image.fromarray((np.clip(c / 2, 0, 1) * 255 + .5).astype('u1')).save(f'{PUBLIC_}/roof/tint-{k}.webp', quality=90, method=6); total += len(alpha) + os.path.getsize(f'{PUBLIC_}/roof/tint-{k}.webp')
    print('moon', round(total / 1e6, 2), 'MB')

def dirt(P):
    """Thirty years of rain on the panes: streaks that run down, thickest above the bars."""
    from room import rough
    global DIRT
    if 'DIRT' not in globals(): a = rough((1024, 2048), (5, 90), 5, 201, .6); b = rough((1024, 2048), (9, 14), 5, 231, .6); DIRT = np.clip((a * .55 + b * .75 - .42) * 2.2, 0, 1)
    u = (np.arctan2(P[..., 0], P[..., 2]) / (2 * np.pi) % 1 * 2047).astype(int); v = (np.clip(P[..., 1] / 7., 0, 1) * 1023).astype(int); return DIRT[v, u]
def wall_at(D):
    """How far the glass is from the eye in every direction."""
    lo, hi = np.zeros(D.shape[:-1]), np.full(D.shape[:-1], 14.)
    def outside(t):
        P = EYE + D * t[..., None]; r = np.hypot(P[..., 0], P[..., 2]); y = P[..., 1]; a = np.arcsin(np.clip((y - 2.9) / 4., 0, 1)); return (r > np.where(y < 2.9, 5.6, 5.6 * np.cos(a))) | (y > 6.9) | (y < 0)
    for _ in range(18): m = (lo + hi) / 2; o = outside(m); hi = np.where(o, m, hi); lo = np.where(o, lo, m)
    return lo
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if a[0] == 'read': read(a[1])
    elif a[0] == 'moon': moon(a[1], int(a[2]), int(a[3]))
    else: os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'house'), exist_ok=True); pack(a[1], int(a[2]), int(a[3]), int(a[4]))
