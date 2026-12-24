// The whole story as a film, frame by frame: what somebody does who does what they should, or (`wheelfirst`) somebody who turns the wheel before anything else, or (`alone`) nobody helps once she is awake, or (`nothing`) nobody does anything at all.
//   node scripts/story.mjs [played|wheelfirst|alone|nothing] [port] [first step]      into reports/story/
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { withStill } from './shot.mjs'
const [how = 'played', port = '5426', step = ''] = process.argv.slice(2)
const FPS = 30, out = `reports/story/${how}${step ? `-${step}` : ''}.mp4`
mkdirSync('reports/story', { recursive: true })
await withStill(async page => {
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', `${out}.silent.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  const told = []
  let last = '', after = 0, most = { calls: 0, triangles: 0 }
  await page.evaluate(() => { window.__still.hold(1) })
  for (let i = 0; i < FPS * (Number(process.argv[5]) || 260) && after < FPS * 16; i++) {
    const r = await page.evaluate(([dt, how]) => {
      const s = window.__still, w = s.world, { story, mind, lamp } = w
      window.__t = (window.__t ?? 0) + dt
      const ease = (o, k, goal, rate) => { o[k] += (goal - o[k]) * (1 - Math.exp(-dt * rate)) }
      const v = window.__v ??= { yaw: 0, pitch: -0.13, x: lamp.x, y: lamp.y, z: lamp.z, palm: 0, wheel: 0, cup: 0 }
      const first = how === 'wheelfirst', played = how === 'played' || first, carries = how !== 'nothing' && story.step === 'lamp' && (played || mind.step !== 'open') && window.__t > 1.5
      if (carries) { ease(v, 'x', 0.44, 1.6); ease(v, 'y', 1.83, 1.6); ease(v, 'z', 1.62, 1.6) }
      s.doing = {}
      ease(v, 'palm', played && ((story.act === 'offer' && story.since > 1 && !(first && w.roof.open < .5)) || (story.step === 'after' && story.since > 9)) ? 1.03 : 0, 2.5)
      ease(v, 'wheel', (played && story.step === 'wheel' && (first || story.since > 3)) || (first && story.act === 'offer' && story.since > 1 && w.roof.open < .5) ? 1.03 : 0, 3)
      ease(v, 'cup', played && story.step === 'dark' && story.since > 10.5 && w.flame.alive > 0 ? 1.03 : 0, 2.5)
      for (const k of ['palm', 'wheel', 'cup']) s.act[k] = Math.min(1, v[k])
      // While the moon shines in, a hand strokes her breast; it is gone before the other one closes the flame in.
      const pets = how === 'played' && ((story.step === 'choice' && story.since > 1.5) || (story.step === 'dark' && story.since < 9.5))
      v.pet = (v.pet ?? 0) + ((pets ? 1 : 0) - (v.pet ?? 0)) * (1 - Math.exp(-dt * 2.2))
      s.touch[0] = v.pet > 0.03 ? { at: [-0.34 - 0.1 * (1 - v.pet), 1.35 - 0.5 * (1 - v.pet) + 0.05 * Math.sin(window.__t * 2), 1.6 + 0.4 * (1 - v.pet)], turn: [1.1, 0.3, 0], closed: 0.15, by: 'tip' } : null
      const took = carries && !window.__had; window.__had = carries
      s.step(dt, carries ? [v.x, v.y, v.z] : null)
      const { root } = mind
      const up = story.step === 'dark' ? -.3 : story.act === 'stay' ? Math.max(0, 1 - Math.abs(story.since - 3) / 3) : story.step === 'flight' ? Math.min(1, story.since / 5) : story.step === 'wheel' ? (w.roof.open < 0.25 ? -0.3 : 0.8) : story.step === 'after' ? story.since < 7 ? 0.95 : 0 : story.act === 'offer' ? -0.42 : 0
      ease(v, 'pitch', -0.13 + 0.85 * up - (story.step === 'after' && story.since > 9 ? 0.35 : 0), 1.4)
      ease(v, 'yaw', story.step === 'wheel' && w.roof.open < 0.25 ? 0.62 : story.act === 'stump' ? 0 : story.step === 'dark' ? -.12 : -Math.atan2(root.x, 2.25 - Math.min(root.z, 1.4)) * (story.step === 'flight' ? 0.3 : 0.7), 1.4)
      if (story.step === 'flight') {
        // After her, as anybody would.
        const dx = root.x, dy = root.y + .6 - 1.62, dz = root.z - 2.25, flat = Math.hypot(dx, dz)
        ease(v, 'pitch', Math.min(1.1, Math.atan2(dy, flat)), 2.2); ease(v, 'yaw', Math.max(-.9, Math.min(.9, dz < 0 ? -Math.atan2(dx, -dz) : -.9 * Math.sign(dx))), 2.2)
      }
      s.look(v.yaw, v.pitch); s.note(took)
      return { url: s.take('image/jpeg', 0.88), step: story.step, act: story.act, cost: s.cost(), t: window.__t }
    }, [1 / FPS, how])
    if (`${r.step} ${r.act}` !== last) { last = `${r.step} ${r.act}`; told.push(`${last} ${r.t.toFixed(0)}s`) }
    if (r.cost.calls >= most.calls) most = { ...r.cost, at: last }
    if (r.step === 'after') after++
    if (!ffmpeg.stdin.write(Buffer.from(r.url.slice(r.url.indexOf(',') + 1), 'base64'))) await new Promise(done => ffmpeg.stdin.once('drain', done))
  }
  ffmpeg.stdin.end()
  await new Promise(done => ffmpeg.once('close', done))
  // The sound that belongs to it, computed from what was noted in every picture.
  const pcm = Buffer.from(await page.evaluate(fps => window.__still.score(fps), FPS), 'base64')
  writeFileSync(`${out}.pcm`, pcm)
  await new Promise(done => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${out}.silent.mp4`, '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', `${out}.pcm`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', out], { stdio: 'inherit' }).once('close', done))
  rmSync(`${out}.silent.mp4`); rmSync(`${out}.pcm`)
  console.log(out, told.join(' | '), 'most, one eye:', JSON.stringify(most))
}, `w=720&h=752${step ? `&step=${step}` : ''}`, Number(port))
