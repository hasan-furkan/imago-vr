"""Flat outlines of the right wings, in metres: x outward, z up, hinge at the origin."""
import numpy as np

def spline(pts, n=40, closed=False):
    P = np.array(pts, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        a, b, c, d = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    out.append(P[-1:])
    return np.vstack(out)

def resample(c, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, c[:, 0]), np.interp(s, d, c[:, 1])], 1)

# leading edge and trailing edge share the root and the tip
FORE_LEAD = spline([(0, .05), (.28, .20), (.70, .42), (1.12, .575), (1.45, .60), (1.62, .50)])
FORE_TRAIL = spline([(0, -.24), (.35, -.30), (.75, -.33), (1.08, -.33), (1.24, -.20), (1.33, .05), (1.46, .30), (1.62, .50)])
HIND_LEAD = spline([(0, -.02), (.40, -.10), (.80, -.20), (.98, -.36), (.96, -.58), (.80, -.76), (.665, -.90),
                    (.615, -1.05), (.64, -1.20), (.70, -1.33), (.69, -1.44), (.60, -1.50)])
HIND_TRAIL = spline([(0, -.16), (.05, -.36), (.13, -.56), (.24, -.72), (.36, -.84), (.455, -.94), (.49, -1.06),
                     (.505, -1.20), (.53, -1.33), (.53, -1.43), (.60, -1.50)])
BOX = {'fore': (-.05, 1.70, -.42, .68), 'hind': (-.05, 1.05, -1.56, .06)}

def grid(kind, nu, nv):
    a, b = (FORE_LEAD, FORE_TRAIL) if kind == 'fore' else (HIND_LEAD, HIND_TRAIL)
    A, B = resample(a, nu), resample(b, nu)
    v = np.linspace(0, 1, nv)[None, :, None]
    return A[:, None] * (1 - v) + B[:, None] * v
