"""Where a place on a flat wing lies in the wing picture."""
import numpy as np
import wingshape as ws
SIZE, ROW, PPM = 2048, 1024, 928
def place(kind, q):
    x0, x1, z0, z1 = ws.BOX[kind]; w, h = (x1 - x0) * PPM, (z1 - z0) * PPM; x, y = (q[:, 0] - x0) * PPM, (z1 - q[:, 1]) * PPM
    if kind == 'hind': x, y = y, w - x + ROW        # np.rot90
    return np.clip(np.stack([x, y], 1) / SIZE, 0, 1)
