# Fur: three ways, one choice

Compared in the same light, at 2.2 m and at 1.1 m (headless browser on the computer, not the headset).

| | Triangles | Look | Cost |
|---|---|---|---|
| Modelled tufts, opaque | 25,700 | cut plastic up close, a clean outline | lowest |
| **Cards with hairs cut into them** | 25,700 | single hairs at the outline, soft inside | the same, plus one test per pixel |
| 16 shells | 74,800 | dots and steps at the outline, which is where the eye looks in stereo | up to 16 layers over the middle of the view |

Chosen: cards. The hairs are cut by a few lines of shader (no picture to load) and their edges use alpha to coverage, so nothing is
blended or sorted. Far away the hairs melt into one lock instead of flickering. The picture in the water uses the opaque tufts.
