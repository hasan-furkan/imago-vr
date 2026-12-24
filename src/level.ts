/**
 * How much the headset is asked to draw. `low` is for the case that 72 pictures per second are not reached:
 * half of the locks (each wider), a plainer light in them, no fur in the water, fewer pixels, most of all at the edge.
 * Open the page with ?level=low, or change the constant. A visit that begins with `full` and does not reach 72 goes
 * over to it by itself, slowly (Visit.ts, view/thrift.ts); only the size of the picture stays then as it was.
 */
export type Level = 'full' | 'low'
export const LEVEL: Level = 'full'

const asked = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('level')
export const level: Level = asked === 'low' || asked === 'full' ? asked : LEVEL
