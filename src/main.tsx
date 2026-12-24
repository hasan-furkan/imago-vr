import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Embedded } from './Embedded'
import { Door, isHeld } from './door'
import { logErrors } from './log'

const query = new URLSearchParams(location.search)
// Both are removed from the built page.
const still = import.meta.env.DEV && query.has('still')
const emulated = import.meta.env.DEV && query.has('emulate') ? import('./dev/emulation').then(dev => dev.emulateHeadset(query)) : Promise.resolve()

// The doorway stands as soon as the frame has loaded, before anything else is known.
const door = isHeld() && !still ? new Door(emulated) : null
if (door) window.imagoVR = door

async function start(): Promise<void> {
  if (import.meta.env.DEV && still) { await (await import('./dev/still')).still(query); return }
  await emulated
  logErrors()
  const root = document.getElementById('root')
  if (root) createRoot(root).render(door ? <Embedded door={door} /> : <App />)
}
void start()
