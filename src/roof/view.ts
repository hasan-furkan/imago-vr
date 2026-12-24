import { Group } from 'three'
import { shared } from '../view/light'
import type { RoomAssets } from '../view/room'
import { Dome } from './dome'
import { Leaves } from './leaves'
import type { Roof } from './roof'
import { WheelView } from './wheel'

/** The wheel, the leaves of the roof with the sky above them, and the dry leaves that fall. Four draw calls for one eye. */
export class RoofView {
  readonly group = new Group()
  private readonly wheel = new WheelView()
  private readonly dome: Dome
  private readonly leaves = new Leaves()

  constructor(assets: RoomAssets) {
    this.dome = new Dome(assets)
    this.group.add(this.wheel.mesh, this.dome.group, this.leaves.mesh)
  }

  /** After `shared.uTime` was set. */
  update(roof: Roof): void {
    shared.uRoof.value = roof.open
    shared.uMoon.value = roof.moon
    this.wheel.update(roof, shared.uTime.value)
    this.dome.update(roof.open, roof.speed)
    this.leaves.update(roof.open, roof.calls)
  }
}
