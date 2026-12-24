"""Small helpers for making meshes with numpy. Coordinates are those of the page: x right, y up, z towards the visitor, metres."""
import json
import math
import os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, '..', 'public')

def unit(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def grid_faces(nu, nv, wrap=False):
    i = np.arange(nu - 1)[:, None]; j = np.arange(nv if wrap else nv - 1)[None]
    a = i * nv + j; b = i * nv + (j + 1) % nv; c = a + nv; d = b + nv
    return np.stack([np.stack([a, c, b], -1), np.stack([b, c, d], -1)], 2).reshape(-1, 3)
def frame(P, up=(0, 0, 1.)):
    """Tangent, normal and binormal along a line, without twist."""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); up = np.array(up, float)
    if abs(T[0] @ up) > .9: up = np.array([1., 0, 0])
    N = np.empty_like(P); v = up - T[0] * (up @ T[0]); N[0] = v / np.linalg.norm(v)
    for i in range(1, len(P)):
        v = N[i - 1] - T[i] * (N[i - 1] @ T[i]); N[i] = v / (np.linalg.norm(v) + 1e-9)
    return T, N, np.cross(T, N)
def tube(P, R, n=8, squash=1.):
    P = np.asarray(P, float); m = len(P); R = np.broadcast_to(np.asarray(R, float), (m,)); T, N, B = frame(P)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    O = np.cos(a)[None, :, None] * N[:, None] + np.sin(a)[None, :, None] * B[:, None] * squash
    V = P[:, None] + R[:, None, None] * O
    return V.reshape(-1, 3), unit(O).reshape(-1, 3), grid_faces(m, n, True), np.repeat(np.linspace(0, 1, m), n)
def lathe(prof, n=32):
    """A turned shape around y; prof is a list of (radius, height)."""
    P = np.array(prof, float); a = np.linspace(0, 2 * math.pi, n + 1)
    d = np.gradient(P, axis=0); nr = unit(np.stack([d[:, 1], -d[:, 0]], 1))
    V = np.stack([P[:, None, 0] * np.cos(a), np.repeat(P[:, 1:2], n + 1, 1), P[:, None, 0] * np.sin(a)], -1)
    N = np.stack([nr[:, None, 0] * np.cos(a), np.repeat(nr[:, 1:2], n + 1, 1), nr[:, None, 0] * np.sin(a)], -1)
    uv = np.stack(np.broadcast_arrays(a[None] / (2 * math.pi), np.linspace(0, 1, len(P))[:, None]), -1)
    return V.reshape(-1, 3), N.reshape(-1, 3), grid_faces(len(P), n + 1), uv.reshape(-1, 2)
def ball(c, r, nu=16, nv=24):
    t = np.linspace(0, math.pi, nu); a = np.linspace(0, 2 * math.pi, nv, endpoint=False)
    D = np.stack([np.sin(t)[:, None] * np.sin(a)[None], np.repeat(np.cos(t)[:, None], nv, 1), np.sin(t)[:, None] * np.cos(a)[None]], -1).reshape(-1, 3)
    return D * np.array(r) + np.array(c), unit(D / np.array(r)), grid_faces(nu, nv, True)
def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return unit(N)
def join(parts):
    """Joins meshes given as dicts of arrays with the same keys; 'index' is shifted."""
    out = {k: [] for k in parts[0]}; o = 0
    for p in parts:
        for k in out: out[k].append(np.asarray(p[k]) + (o if k == 'index' else 0))
        o += len(p['position'] if 'position' in p else p['at'])
    return {k: np.concatenate(v) for k, v in out.items()}

class Pack:
    """One file for all meshes: a line of JSON, then the numbers."""
    KINDS = {'f4': 'f32', 'f2': 'f16', 'i1': 'i8', 'u1': 'u8', 'u2': 'u16', 'u4': 'u32', 'i2': 'i16'}
    def __init__(self): self.head, self.data, self.size = {}, [], 0
    def _put(self, a):
        a = np.ascontiguousarray(a); kind = self.KINDS[a.dtype.str[1:]]; b = a.tobytes(); at = self.size
        b += b'\0' * (-len(b) % 4); self.data.append(b); self.size += len(b); return kind, at
    def mesh(self, name, attributes, index):
        n = len(next(iter(attributes.values()))); index = np.asarray(index).reshape(-1).astype('u2' if n < 65536 else 'u4'); m = {'count': n, 'attributes': {}}
        for k, a in attributes.items():
            a = a.reshape(n, -1); kind, at = self._put(a); m['attributes'][k] = {'kind': kind, 'at': at, 'size': a.shape[1]}
        kind, at = self._put(index); m['index'] = {'kind': kind, 'at': at, 'count': len(index)}; self.head[name] = m
        print(f'{name:14s} {n:7d} vertices {len(index) // 3:7d} triangles')
    def block(self, name, a):
        kind, at = self._put(a); self.head[name] = {'kind': kind, 'at': at, 'shape': list(a.shape)}
    def save(self, path):
        h = json.dumps(self.head, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4)
        with open(path, 'wb') as f: f.write(np.uint32(len(h)).tobytes()); f.write(h); f.write(b''.join(self.data))
        print(path, round(os.path.getsize(path) / 1e6, 2), 'MB')
def i8(v): return np.clip(np.round(np.asarray(v) * 127), -127, 127).astype('i1')
def u8(v): return np.clip(np.round(np.asarray(v) * 255), 0, 255).astype('u1')
def four(v, w=0.): return np.concatenate([v, np.broadcast_to(np.asarray(w, float).reshape(-1, 1), (len(v), 1))], 1)
def along(P, n):
    """n points at even distances along a line in space."""
    P = np.asarray(P, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; s = np.linspace(0, d[-1], n); return np.stack([np.interp(s, d, P[:, k]) for k in range(P.shape[1])], 1)
