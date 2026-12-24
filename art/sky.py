"""Cloud for the sky over the open roof, dirt for its panes: public/roof/sky.webp, repeats in both directions."""
import os
import numpy as np
from PIL import Image
from room import rough
from shape import PUBLIC
S = (512, 512)
def even(a): r = a.ravel().argsort().argsort().reshape(a.shape) / a.size; return .5 * r + .5 * (a - a.min()) / (a.max() - a.min())
big, fine, rain = even(rough(S, (5, 5), 6, 301)), even(rough(S, (13, 13), 5, 331)), even(rough(S, (4, 60), 5, 361))
os.makedirs(f'{PUBLIC}/roof', exist_ok=True); p = f'{PUBLIC}/roof/sky.webp'; Image.fromarray((np.dstack([big, fine, rain]) * 255).astype('u1')).save(p, quality=88, method=6); print(p, os.path.getsize(p))
