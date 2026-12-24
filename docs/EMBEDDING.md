# Entering from another page

A page of the **same origin** can hold this one in an iframe and take the visitor into the headset with one press of its own button. The frame then shows nothing and offers a doorway: `window.imagoVR` (`src/door.ts`, version 1).

```html
<iframe id="vr" src="/vr/" title="Imago" style="position: fixed; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; pointer-events: none"></iframe>
```

```js
const frame = document.getElementById('vr')
frame.addEventListener('load', async () => {
  const vr = frame.contentWindow.imagoVR
  const { headset } = await vr.ready
  if (!headset) return            // no immersive-vr here
  button.onclick = () => {
    vr.enter().catch(error => show(error.message))   // first, with no await before it
    vr.ended.then(({ message }) => { if (message) show(message) })
  }
})
```

| Name | What it does |
|---|---|
| `version` | `1`. It goes up when a name or a promise below changes. |
| `ready` | Promise of `{ headset }`. Wait for it before you offer the button. |
| `preload()` | Optional. Fetches the house (17 MB) and prepares it. Resolves when it stands; rejects if it could not be loaded, and the next call tries again. |
| `enter()` | Asks for the session at once, inside the caller's click. Resolves when the visitor is in the headset, rejects with an `Error` whose message can be shown. During a visit it returns the promise of that visit. |
| `ended` | Promise of `{ message }`. Every `enter()` makes a new one, so read it right after calling `enter()`. Resolves when the visitor is back, also when the headset refused. `message` is a sentence to show, or `null`. |

## What to know

- **The click.** Browsers give a session only to a press. A press in the outer page counts in a frame of the same origin, but only for a moment: call `enter()` directly in the handler.
- **The frame needs a size.** With `display: none` its canvas is never made, and `ready` does not resolve. `opacity: 0` is fine.
- **Nothing large is loaded unasked.** Before `preload()` or `enter()` the frame has its script (about 400 KB compressed) and an empty canvas. If the house is not there when the visitor enters, they wait in the dark with a little drifting dust.
- **The microphone is never asked for.** Such a question would take the visitor out of the headset. If they have allowed it for this origin before, breath works. If not, a hand round the glass puts the flame out, or the draught does.
- **The first time**, the headset itself may ask whether the page may use VR and hands. No page can avoid that.
- **Memory.** After a visit the house stays ready for the next one. Remove the frame to free it. Pause your own drawing during a visit.
- **Headers of the outer page:** `frame-src 'self'` (or `default-src 'self'`). If its `Permissions-Policy` names `xr-spatial-tracking` or `microphone`, both need `self`.
