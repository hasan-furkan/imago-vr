import { NAMES, made, variants } from './make'

/** Makes all sounds beside the page, so that no picture has to wait for them. */
for (const name of NAMES) for (let which = 0; which < variants(name); which++) {
  const samples = made(name, which)
  self.postMessage({ name, which, samples }, { transfer: [samples.buffer] })
}
self.close()
