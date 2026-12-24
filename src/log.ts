import type { DiaryEvent } from './core/diary'
import { KeptLog } from './core/keptLog'

/**
 * Development log: small facts about a session, sent to the developer's own machine. It is off
 * unless the server was started with IMAGO_LOG=<file>; in the built page this does nothing. Hand motion is never passed to it. Without a cable the lines wait on the device (core/keptLog.ts).
 */
export type LogEvent =
  | 'page' | 'session-start' | 'session-end' | 'placed' | 'tracking-lost' | 'tracking-found' | 'hand-ready' | 'lamp-taken' | 'lamp-let-go'
  | 'step' | 'story' | 'wheel-taken' | 'microphone' | 'ear' | 'flame-out' | 'foot' | 'frames' | 'long-picture' | 'visibility' | 'eased' | 'error' | DiaryEvent

/** Kept to the last when there is not room for everything. */
const MATTERS: readonly LogEvent[] = ['page', 'session-start', 'session-end', 'step', 'story', 'frames', 'error', 'eased', 'wheel-taken', 'flame-out', 'ear', 'foot', 'step-done', 'blow', 'palm-offered', 'foot-landed', 'wheel-seen', 'visit']
const NO_ANSWER = 8000
let kept: KeptLog | null = null

function waiting(): KeptLog {
  if (kept) return kept
  let shelf: Storage | null = null
  try { shelf = window.localStorage } catch { /* Blocked: the lines live as long as the page. */ }
  const log = kept = new KeptLog(shelf, async line => {
    const answer = await fetch('/__log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: line, signal: AbortSignal.timeout(NO_ANSWER) })
    // What the computer will never take must not hold up the rest.
    return answer.ok || answer.status < 500
  })
  const ask = (): void => { void log.send() }
  window.addEventListener('online', ask)
  document.addEventListener('visibilitychange', ask)
  return log
}

export function log(event: LogEvent, data: Record<string, unknown> = {}): void {
  if (!import.meta.env.DEV || !import.meta.env.IMAGO_LOG) return
  waiting().add(JSON.stringify({ event, at: new Date().toISOString(), ...data }), MATTERS.includes(event))
}

export function logErrors(): void {
  window.addEventListener('error', e => { log('error', { message: String(e.message).slice(0, 500), where: `${e.filename}:${e.lineno}` }) })
  window.addEventListener('unhandledrejection', e => { log('error', { message: String(e.reason).slice(0, 500) }) })
}
