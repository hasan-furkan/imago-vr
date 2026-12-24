import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Door } from './door'
import { log } from './log'
import { Stage } from './Stage'
import { loadAssets, type Assets } from './World'

/** The page without a face: another page holds it, and enters through the doorway (door.ts). */
export function Embedded({ door }: { door: Door }): React.JSX.Element | null {
  const { run, wanted, failed } = useSyncExternalStore(door.subscribe, door.snapshot)
  const [headset, setHeadset] = useState(false)
  const [assets, setAssets] = useState<Assets | null>(null)
  const [prepared, setPrepared] = useState(false)

  useEffect(() => { void door.supported.then(setHeadset) }, [door])
  useEffect(() => {
    if (!wanted) return
    loadAssets().then(setAssets, (error: unknown) => {
      log('error', { message: `not loaded: ${String(error)}` })
      door.houseFailed()
    })
  }, [door, wanted])

  const ready = useCallback(() => {
    setPrepared(true)
    door.houseReady()
  }, [door])
  const end = useCallback((message?: string) => { door.finish(message) }, [door])

  // The surface is made at once, and empty: in the headset the page may not be painted any more, and it would never come.
  return headset ? <Stage run={run} assets={assets} prepared={prepared} failed={failed} onSurface={door.surfaceReady} onReady={ready} onEnd={end} /> : null
}
