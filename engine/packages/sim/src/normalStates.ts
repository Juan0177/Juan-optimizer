/** `NormalStateStart.index` of a mode's own Normal Attack, which isn't one of the string's */
export const SPECIAL_NORMAL = -1

export interface NormalStateStart {
  offset: number
  /** Zero-based position in the character's normal string (`SPECIAL_NORMAL`: not part of it) */
  index: number
  /** How long the state lasts, when it ends before the action does */
  length?: number
  /** A form's own start delays, when they aren't the character's usual ones (normalDelays.ts) */
  delays?: readonly [xingqiu: number, yelan: number]
}
