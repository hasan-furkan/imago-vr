import { createRoot } from 'react-dom/client'
import { App } from './App'
import { logErrors } from './log'

async function start(): Promise<void> {
  const query = new URLSearchParams(location.search)
  // Both are removed from the built page.
  if (import.meta.env.DEV && query.has('still')) { await (await import('./dev/still')).still(query); return }
  if (import.meta.env.DEV && query.has('emulate')) await (await import('./dev/emulation')).emulateHeadset(query)
  logErrors()
  const root = document.getElementById('root')
  if (root) createRoot(root).render(<App />)
}
void start()
