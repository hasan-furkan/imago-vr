# Licence of the assets

Copyright (c) 2026 Hasan Furkan Köprülü.

The works listed here are licensed under the Creative Commons Attribution-NonCommercial 4.0 International Licence (CC BY-NC 4.0).

- Summary: https://creativecommons.org/licenses/by-nc/4.0/
- Legal code: https://creativecommons.org/licenses/by-nc/4.0/legalcode

## What falls under it

| What | Where |
|---|---|
| The moth: her shape, fur, legs, antennae, the table of wing poses, the iron stand she sits on | `public/moth.bin` |
| Her wings: colour, veins, relief | `public/wing-color.webp`, `public/wing-normal.webp` |
| The place, within reach: pool rim, floor, stump, plants, moss | `public/room.bin`, `public/floor.webp`, `public/stone.webp`, `public/bark.webp` |
| The place, out of reach: the rendered palm house | `public/house/` |
| The open roof and its sky | `public/roof/` |
| The picture on the first page, the picture for links, the icon | `public/first.webp`, `public/share.jpg`, `public/favicon.svg` |
| The sounds, as they are heard or written to files | computed by `src/audio/` |
| The clip and its small version | `media/` |

The programs that make these works (`art/`, `src/`, `scripts/`) are code and fall under the MIT licence in `LICENSE`. What they put out in the form listed above falls under CC BY-NC 4.0.

## Where it comes from

Everything in the table was made for this project by its own programs. No picture, model or sound was downloaded.

- The moth, what is within reach, the wings and the sky are written by the scripts in `art/`.
- The palm house was rendered in Blender from a scene that was built by scripts of the author. Its few painted textures were also made by a script. What the code calls the photograph is this render, seen from the visitor's eyes, not a photo.

## Not ours

`src/core/poses.json` holds hand poses from [iwer](https://github.com/meta-quest/immersive-web-emulation-runtime) 2.8.0. They are under the MIT licence:

```
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The npm packages in `package.json` are not part of this repository and keep their own licences.
