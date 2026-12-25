import { Color, Scene, Vector3, type Object3D } from 'three'
import type { Place } from './core/grab'
import { smoothstep, wander } from './core/noise'
import { Life, type Doing } from './Life'
import { flameShape } from './breath/shape'
import { Smoke } from './breath/smoke'
import { AirDust } from './dust/air'
import { dust } from './dust/skin'
import { RoofView, shared } from './parts'
import { LampView } from './view/lamp'
import { Words } from './view/words'
import { asset } from './asset'
import { MothView, picture } from './view/moth'
import { Pack } from './view/pack'
import { Thrift } from './view/thrift'
import { RoomView, loadRoom, type RoomAssets } from './view/room'

export { VISITOR, wantedStep, type Doing } from './Life'
export type { Place }

export interface Assets { pack: Pack; color: Awaited<ReturnType<typeof picture>>; normal: Awaited<ReturnType<typeof picture>>; room: RoomAssets }
export async function loadAssets(): Promise<Assets> {
  const [pack, color, normal, room] = await Promise.all([Pack.load(asset('moth.bin')), picture(asset('wing-color.webp'), 8), picture(asset('wing-normal.webp'), 8), loadRoom()])
  return { pack, color, normal, room }
}

const way = new Vector3()

/** The house and who is in it, to be seen. The same for headset, mouse and tests. */
export class World extends Life {
  readonly scene = new Scene()
  readonly moth: MothView
  readonly lampView = new LampView()
  readonly thrift = new Thrift()
  private readonly roofView: RoofView
  private readonly wetFur: Object3D | undefined
  private readonly smoke = new Smoke()
  readonly words = new Words('Blow out the flame')
  /** For whom no breath can be heard: the other way is said, too. */
  readonly wordsOfHand = new Words('Blow out the flame,', 'or close a hand round the glass')
  private hears = true
  private readonly airDust: AirDust

  constructor(assets: Assets, random?: () => number, furKind?: string) {
    super(random)
    this.scene.background = new Color(0)
    this.scene.matrixWorldAutoUpdate = true
    this.moth = new MothView(assets.pack, assets.color, assets.normal, this.thrift, furKind)
    this.roofView = new RoofView(assets.room)
    this.airDust = new AirDust(random)
    this.wetFur = this.moth.reflection.getObjectByName('furLow')
    this.scene.add(this.roofView.group, new RoomView(assets.room, this.thrift).group, this.moth.group, this.moth.reflection, this.lampView.group, this.lampView.reflection, this.smoke.mesh, this.airDust.points, this.words.mesh, this.wordsOfHand.mesh)
  }

  /** `hand`: where the handle is carried to, or null. */
  update(dt: number, visitor: Place, hand: Place | null, twist?: number, doing: Doing = {}): void {
    this.think(dt, visitor, hand, twist, doing)
    this.show(dt)
    // Which of the two is settled before they appear: they do not change while they are read.
    if (this.signs.words === 0) this.hears = doing.hears ?? true
    this.words.update(dt, this.hears ? this.signs.words : 0, shared.uLamp.value, visitor, this.mind.root)
    this.wordsOfHand.update(dt, this.hears ? 0 : this.signs.words, shared.uLamp.value, visitor, this.mind.root)
  }

  private show(dt: number): void {
    const { lamp, mind, story, roof, flame, time } = this
    flameShape.uAlive.value = flame.alive
    flameShape.uLie.value = flame.lie
    flameShape.uFlutter.value = flame.flutter
    this.lampView.update(lamp, flame.alive)
    way.set(flame.way.x, 0, flame.way.z).applyMatrix3(shared.uLampTurn.value)
    flameShape.uLieTo.value.set(way.x, way.z)
    this.smoke.update(flame, roof.moon)
    this.moth.update(mind)
    this.thrift.update(dt)
    // On her stand the rim hides nearly all of her picture in the pool: its fur (12,900 triangles for both eyes) is not seen there.
    if (this.wetFur) this.wetFur.visible = story.act === 'stump' || story.act === 'to-rim'
    dust.uDust.value = story.dust
    // At the edge of the view it must not shine while one looks at her for the first time.
    this.iron += ((story.step === 'lamp' ? 0.25 : story.step === 'hand' && roof.open < 0.5 ? 0.6 : 1) - this.iron) * Math.min(1, dt * 0.8)
    shared.uWheel.value = this.iron
    // What she sheds where she passes; high up there is nobody to see it.
    const { root } = mind
    const sheds = story.step === 'flight' && mind.carriage.flying && root.y < 4
    this.airDust.update(dt, sheds ? { x: root.x, y: root.y + 0.6, z: root.z } : null, 90, roof.moon)
    shared.uExposure.value = story.eyes
    shared.uTime.value = time
    // After the time. It sets the moonlight, too.
    this.roofView.update(roof)
    // Air that the wings move: heard, and seen as rings on the water.
    const stir = Math.min(1, (Math.abs(mind.lag[0]) + Math.abs(mind.lag[1])) * 3.2 + mind.shiver * 0.5 + mind.gust)
    this.gust += (stir - this.gust) * Math.min(1, dt * (stir > this.gust ? 3 : 0.7))
    shared.uGust.value = this.gust
    shared.uGustAge.value = this.gust > 0.04 ? shared.uGustAge.value + dt : 0
    // The flame burns low while it hangs and draws more air when it is carried up.
    const wick = 0.30 + 0.70 * Math.min(1, Math.max(0, lamp.lift * 1.5))
    // Asleep she is dark. Once she is awake, the low lamp still shows her.
    shared.uHood.value = Math.max(smoothstep(0.05, 0.95, lamp.lift), 0.62 * smoothstep(0.4, 1, mind.open[0] * 2), story.step === 'lamp' ? 0 : 0.62, 0.85 * story.flare, 0.55 * story.alone)
    this.wick += (wick - this.wick) * Math.min(1, dt * 1.5)
    shared.uPower.value = 2.25 * (this.wick + 0.75 * story.flare + 0.12 * story.alone) * flame.alive * (1 + 0.07 * wander(time * 6, 40) + 0.05 * wander(time * 15, 41) - 0.10 * Math.min(1, lamp.speed / 2.5))
  }

  /** Everything that ever appears, for one picture: so that nothing has to be made ready in the middle of a visit. */
  showAll(): void {
    // Half open: the leaves of the roof, the sky, what falls, and the moonlight.
    this.roof.open = this.roof.moon = 0.5
    this.roofView.update(this.roof)
    this.smoke.mesh.visible = this.airDust.points.visible = this.words.mesh.visible = this.wordsOfHand.mesh.visible = true
  }

  gust = 0
  private iron = 0.25
  private wick = 0.30
}
