# Imago

[![The moth in the palm house, recorded in the headset](media/imago-vr.gif)](media/imago-vr.mp4)

A three-minute story in virtual reality for the browser. You stand at night in an old palm house, and a moth taller than you sits in the dark in front of you. You take the lamp, she wakes, she comes closer. You can touch her, open the roof with an old wheel, and blow out the flame. Then she flies away.

It is made for the Quest 3S with bare hands (controllers work, too), with WebXR, React Three Fiber and Three.js. On a computer without a headset the same house can be looked at with the mouse.

The clip above is a recording from the headset.

- **Try it:** open https://imago.ihfk.me in the browser of a Quest and press Enter in VR. On a computer the same address tells the story as a page.
- Author: https://ihfk.me

**What was tried:** it has been worn on a Quest 3S only, by the author. The first page and the story were worn from the public address on 2026-12-24. The entrance from the project page, with the breath on the flame, was worn on 2026-12-25. The hints about hand tracking have run only in an emulator so far. Other headsets with WebXR may work, but nobody has checked.

## Run it on a computer

You need Node.js 22.12 or newer, or 20.19 or newer in the 20 line.

```
npm ci
npm run dev
```

- http://127.0.0.1:5410 is the page. Without a headset, choose **Look around without a headset**, then **Enter with the mouse**: drag the lamp, drag the wheel, drag the dark to look around.
- http://127.0.0.1:5410/?emulate runs it in an emulated headset ([iwer](https://github.com/meta-quest/immersive-web-emulation-runtime)) with synthetic hands. There are no buttons for the hands. The tests move them, or you do from the browser's console: `await __emulator.raise(0.5, 1.6)` takes the lamp and lifts it. `src/dev/emulation.ts` lists the rest.

Add these to the address, joined with `&`. Only `level` works in the built page; the others belong to the development server.

| | |
|---|---|
| `step=hand` | begins at a step: `hand`, `wheel`, `choice`, `dark`, `flight` or `after` |
| `level=low` | draws less, for a headset that does not reach 72 pictures a second |
| `emulate&sit`, `&controllers`, `&stereo`, `&turned`, `&nohands` | only with the emulator: sitting, controllers, both eyes, facing away, hand tracking refused |

## Run it on a Quest

1. Turn on developer mode on the headset and install `adb` (Android platform-tools).
2. Connect the cable and allow USB debugging in the headset.
3. Start the server, and in a second terminal connect its port to the headset:

```
npm run dev
adb reverse tcp:5410 tcp:5410
```

4. Open `http://localhost:5410` in the headset's browser, press **Enter VR**, and allow what it asks for.

Browsers give WebXR and the microphone only to secure pages: https, or `localhost`. `adb reverse` makes the computer's server appear as `localhost` in the headset, so no certificate is needed. The address of your computer in the home network would not work over plain http.

On Windows, `scripts\headset.ps1` does all of this in one command. `-Stop` stops the server it started.

`npm run build` writes the finished page to `dist/`. Any static host with https can serve it, from the root of a domain or from a folder. Another page of the same origin can hold it in an iframe and enter with its own button: see `docs/EMBEDDING.md`. The `Dockerfile` builds the page and serves it with nginx; `deploy/` holds the nginx settings and the headers the page needs.

## The steps of the story

`src/core/story.ts` holds the story as plain numbers, without pictures or headset. The names are those of `?step=`.

| Step | What you can do | If you do nothing |
|---|---|---|
| `lamp` | Take the lamp and raise it. She wakes and opens her wings. | The wick flares up, and after 60 s she wakes by herself. |
| `hand` | She comes to you. Hold out an open palm and she lays a foot in it. Stroke her. | She touches the lamp instead. |
| `wheel` | Turn the wheel on the left. The roof opens. | It creaks to be found, then gives way a little at a time. |
| `choice` | The moon shines in. Stay with her, or blow. | It goes on after some seconds. |
| `dark` | Blow out the flame, or close your hand round the glass. | She fans it, and a draught puts it out. |
| `flight` | Watch her leave through the roof. | |
| `after` | Look at your hands: the dust of her wings is on them. | |

The order is not fixed. If you turn the wheel first, or blow the flame out early with the roof open, the story follows you. The tests in `src/core/story.test.ts` run through these ways without a picture.

## Hands and microphone

- **Hands.** The headset tells where the joints of your hands are. The page draws hands in your own size from them, and works out whether you grip, stroke or hold out a palm. A held lamp stays in the hand when tracking is lost for a moment. If hand tracking is off or refused, a line in the headset says so, and the controllers hold things with the trigger.
- **Microphone.** It is only there for your breath on the flame. Each short piece of sound is looked at in memory (is it moved air, or speech, laughter, a knock, the page's own sound?) and then forgotten. If you refuse it, everything else works, and a hand round the glass puts the flame out.
- **Nothing leaves the device.** The page loads its own files and nothing else. There are no analytics and no third-party requests, and neither hand data nor sound is stored or sent.

### The development log

It is off unless you ask for it, and it does not exist in the built page. To turn it on, start the server with the name of a file:

```
IMAGO_LOG=reports/device-log.jsonl npm run dev                    # bash
$env:IMAGO_LOG = 'reports/device-log.jsonl'; npm run dev          # PowerShell
```

The page then sends short lines to the server on your own computer, which appends them to that file. While the cable is out they wait in the browser's storage. The lines say:

- the browser's name, and the start and end of a visit
- the height of your eyes, and the height of the lamp when it is taken or let go
- the steps and how long they took, and what was touched or offered
- when tracking was lost and found
- how strong a breath was, and how loud the microphone was, in decibels
- frame times and errors

It never holds the path of your hands or any sound. It is still a record of a person: do not publish it. `reports/` is ignored by git.

## Budget

Measured in the headset (Quest 3S, its own browser, bare hands, 72 pictures a second asked for), on a visit of 131 seconds through the whole story:

- 71.3 to 72 pictures a second on average in every step.
- The flight is the hardest step: 3.1 % of its pictures came late, at most 0.6 % in any other.
- A few single pictures took much longer. The longest was 136 ms, in the first ten seconds.

Counted on a computer in the emulated headset, both eyes, with hands:

| | |
|---|---|
| Draw calls | at most 80 (limit set for the project: 85) |
| Triangles | at most 323,316 (limit: 330,000) |
| Texture memory | about 250 MB |
| Built page | 18.8 MB |

If too many pictures come late, the page thins out the fur by itself, slowly and without loading anything.

## How it is made

- **The moth** is written in Python with numpy (`art/moth.py`): body, legs, antennae and wings as meshes, packed into one binary file. There is no modelling program and no animation file. How she breathes, looks, walks, flies and answers a hand is computed while you are there (`src/core/mind.ts`, `src/moth/`).
- **The fur** is opaque cards with the hairs cut out in the shader, so nothing is blended or sorted. A hand presses it down. `docs/FUR.md` compares it with modelled tufts and shells.
- **The wings** are flat sheets. A table of 17 poses from closed to open, stored as a 3D texture, bends them in the shader, and everything that grows on them moves along. Colour, veins and how much light comes through are painted by `art/wings.py`.
- **The light in the house** is rendered once in Blender (Cycles) from the place of the visitor's eyes: moonlight, colour, direction and distance of every surface. The pictures lie on a shell with that depth. Because the shader knows where each leaf is and where it faces, the lamp in your hand lights the rendered house live. A second render holds the house with the roof open.
- **What is within reach** (stump, rim, plants, lamp, wheel) is real geometry with procedural textures.
- **The sound** is computed from noise and sines when the page opens (`src/audio/`). There are no sound files.

### Making the assets again

With Python, `numpy` and `Pillow`:

```
python art/moth.py      # public/moth.bin
python art/room.py      # public/room.bin, floor, stone and bark
python art/wings.py     # the two wing pictures
python art/sky.py       # public/roof/sky.webp
```

The files in `public/house` and `public/roof/tint-*` come from `art/cubes.py` and `art/shell.py`, which need the Blender scene of the palm house. The scene was built by scripts of the author, too, but it is not in this repository, so the scripts show the method but cannot be run as they are.

## Tests

```
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run smoke
```

The smoke tests drive the emulated headset in a headless browser and take about four minutes. They ask for Direct3D 11 (`playwright.config.ts`), so they are written for Windows. If port 5420 is taken, set `IMAGO_TEST_PORT`. `scripts/check.ps1` runs everything in one go.

Other scripts: `scripts/story.mjs` films the whole story frame by frame with its sound (needs `ffmpeg`), `scripts/shot.mjs` takes single pictures, `scripts/sound.mjs` writes each sound to a file, `scripts/measure.mjs` and `scripts/measure-steps.mjs` count the budget.

## Known limits

- It has been worn on one model of headset, the Quest 3S.
- The breath is judged by the headset's microphone. Tests use made-up signals; in them, one speech in thirty put the flame out when much of the page's own sound leaked into the microphone.
- The house is a picture with depth, right from where you stand. Lean far to the side and its edges show.
- Your arms are guessed: the headset does not track the elbow. Where both arms cross close to the eyes, the sleeves look wrong.
- With `level=low` the fur looks broader and flatter from near.
- The first seconds of a visit have a few long pictures.

## Credits

Made by Hasan Furkan Köprülü, 2026. The code, the models and the sounds were built with Claude Opus 5.6. A few helper files (hand surface and bones, the emulator set-up, the development log) came from an earlier project of the author.

Built on [three.js](https://threejs.org), [React](https://react.dev), [React Three Fiber](https://github.com/pmndrs/react-three-fiber), [Vite](https://vite.dev) and [iwer](https://github.com/meta-quest/immersive-web-emulation-runtime).

## Licence

The code is under the [MIT licence](LICENSE). The moth, the place, textures, models, sounds and the clip are under CC BY-NC 4.0: see [LICENSE-ASSETS.md](LICENSE-ASSETS.md).
