export const JOINT_NAMES = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip',
] as const

export const JOINTS = JOINT_NAMES.length
/** Position (3), rotation (4), radius (1). */
export const JOINT_STRIDE = 8
export const HAND_FLOATS = JOINTS * JOINT_STRIDE

export const WRIST = 0
export const THUMB_TIP = 4
export const INDEX_TIP = 9
export const MIDDLE_TIP = 14
export const TIPS = [4, 9, 14, 19, 24] as const
/** First joint (metacarpal) of index, middle, ring and little finger. */
export const FINGER_BASES = [5, 10, 15, 20] as const

/** Left is 0, right is 1, everywhere. */
export type HandSide = 0 | 1
export const SIDES: readonly HandSide[] = [0, 1]

/** Reads a typed-array element that is known to exist. */
export const at = (array: ArrayLike<number>, index: number): number => array[index] as number

export const distanceBetween = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number): number =>
  Math.hypot(at(a, i) - at(b, j), at(a, i + 1) - at(b, j + 1), at(a, i + 2) - at(b, j + 2))
