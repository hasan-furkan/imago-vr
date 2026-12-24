import { useCallback, useEffect, useRef, useState } from 'react'
import { FirstPage } from './FirstPage'
import { Sound } from './audio/sound'
import { log } from './log'
import { Breath, willAsk } from './parts'
import { Stage, type Run } from './Stage'
import { loadAssets, type Assets } from './World'
import { checkSupport, requestSession, type Support } from './xr/session'

function startSound(): Sound | null {
  try {
    const sound = new Sound()
    sound.start()
    return sound
  } catch (error) {
    log('error', { message: `no sound: ${String(error)}` })
    return null
  }
}

export function App(): React.JSX.Element {
  const [support, setSupport] = useState<Support | null>(null)
  const [assets, setAssets] = useState<Assets | null>(null)
  const [surface, setSurface] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const [problem, setProblem] = useState('')
  /** Without a headset nothing large is fetched before somebody asks to look around. */
  const [curious, setCurious] = useState(false)
  const breath = useRef<Breath | null>(null)

  useEffect(() => {
    void checkSupport().then(result => {
      setSupport(result)
      log('page', { support: result, browser: navigator.userAgent })
    })
  }, [])

  const needed = support === 'headset' || curious
  useEffect(() => {
    if (!needed) return
    // From the moment one can enter nothing more is fetched: the cable may go.
    loadAssets().then(setAssets, (error: unknown) => {
      log('error', { message: `not loaded: ${String(error)}` })
      setProblem('The house could not be loaded. Load this page again.')
    })
  }, [needed])

  const ready = useCallback(() => { setSurface(true) }, [])
  const end = useCallback((error?: string) => {
    setRun(null)
    if (error) setProblem(error)
  }, [])

  const enter = async (): Promise<void> => {
    setProblem('')
    // The question about the microphone comes first, on the page, and only once. Whoever refuses it visits all the same.
    const own = breath.current ??= new Breath()
    const answer = own.ask().then(() => { log('microphone', { state: own.state }) })
    if (own.state === 'asking' && await willAsk()) {
      await answer
      // The answer may have taken longer than the click counts.
      if (support === 'headset' && !(navigator.userActivation?.isActive ?? true)) {
        setProblem('Ready. Press Enter VR once more.')
        return
      }
    }
    const sound = startSound()
    try {
      setRun({ session: support === 'headset' ? await requestSession() : null, sound, breath: own })
      breath.current = null
    } catch (error) {
      sound?.close()
      const message = error instanceof Error ? error.message : String(error)
      log('error', { message })
      setProblem(message)
    }
  }

  return (
    <>
      {!run && (
        <FirstPage
          support={support} curious={curious} ready={assets !== null && surface} problem={problem}
          onEnter={() => void enter()} onLook={() => { setCurious(true) }}
        />
      )}
      {needed && <Stage run={run} assets={assets} onReady={ready} onEnd={end} />}
    </>
  )
}
