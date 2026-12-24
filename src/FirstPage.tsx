import type { Support } from './xr/session'

interface Props {
  /** null: the browser has not answered yet. */
  support: Support | null
  /** Somebody without a headset wants to look around. */
  curious: boolean
  ready: boolean
  problem: string
  onEnter: () => void
  onLook: () => void
}

/** What a stranger reads before the story: what it is, what it asks for, and why. */
export function FirstPage({ support, curious, ready, problem, onEnter, onLook }: Props): React.JSX.Element {
  const headset = support === 'headset'
  const loading = (headset || curious) && !ready && !problem
  return (
    <main>
      <h1>Imago</h1>
      {headset && (
        <>
          <p>A story of three minutes, for your bare hands. Put the controllers down.</p>
          <button type="button" disabled={!ready} onClick={onEnter}>Enter VR</button>
          <p className="small">
            The microphone is asked for only so that you can blow out the flame. The story works without it, too.
            Nothing you do or say leaves the headset.
          </p>
        </>
      )}
      {support === 'none' && (
        <>
          <p>This story is made for a headset. Open this address in the browser of a Quest: <strong>imago-vr.ihfk.me</strong></p>
          <p><a href="https://imago.ihfk.me">See what it is about</a></p>
          {curious
            ? <button type="button" className="quiet" disabled={!ready} onClick={onEnter}>Enter with the mouse</button>
            : <button type="button" className="quiet" onClick={onLook}>Look around without a headset</button>}
          {curious && (
            <p className="small">
              Drag the lamp, or drag the dark to look around. The microphone is asked for only so that you can blow out
              the flame. It works without it, too, and nothing leaves this device.
            </p>
          )}
        </>
      )}
      {loading && <p className="small" role="status">The house is loading, about 18 MB.</p>}
      {problem && <p role="alert">{problem}</p>}
      <p className="small"><a href="https://github.com/hasan-furkan/imago-vr">Source code</a></p>
    </main>
  )
}
