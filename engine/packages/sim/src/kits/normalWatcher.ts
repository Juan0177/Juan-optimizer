import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from '../parse'
import type { NormalStateStart, SimContext } from '../types'

/**
 * gcsim's normal-attack watcher (internal/template/minazuki): while `active`, the active character
 * entering a normal attack state fires `fire` (unless within `icd` frames of the last one), then
 * every `every` frames while that normal attack state lasts. Used by Xingqiu's and Yelan's bursts,
 * Thoma's burst and Fischl's C6.
 */
export interface NormalWatcher {
  last: number
  tickId: number
  /** The current normal attack state's last frame (`SimContext.actionFrame`) */
  normalEnd: number
  normalStart: number
  firstNormal: boolean
  /** The current normal attack's start delay (gcsim reads the active one's at each tick) */
  startDelay: number
}
export const newNormalWatcher = (): NormalWatcher => ({
  last: Number.NEGATIVE_INFINITY,
  tickId: 0,
  normalEnd: -1,
  normalStart: -1,
  firstNormal: false,
  startDelay: 0,
})

export function watchAction(
  ctx: SimContext,
  w: NormalWatcher,
  action: RotationAction,
  /** How long the action lasts before the next one */
  frames: number,
  hooks: {
    active: (c: SimContext) => boolean
    fire: (c: SimContext) => void
    icd?: number
    every?: number
    /** Whose start delays its check of each Normal Attack follows (normalDelays.ts) */
    delay: 'xingqiu' | 'yelan'
    /** Native periodic checks and cooldowns pause on this character's clock. */
    clock?: CharacterKey
  },
  normalStarts?: readonly NormalStateStart[],
  /** How long the normal-attack state lasts (through a following wait); default `frames` */
  stateFrames?: number
) {
  if (action.kind !== 'normal' && !normalStarts) {
    w.normalEnd = ctx.actionFrame
    return
  }
  const end = ctx.actionFrame + (stateFrames ?? frames)
  const count = Math.max(1, action.count ?? 1)
  const starts: readonly NormalStateStart[] =
    normalStarts ??
    Array.from({ length: count }, (_, i) => ({
      offset: Math.round((i * frames) / count),
      index: i,
    }))
  // (a first press that is another attack ends the normal attack state, as any other action)
  w.normalEnd = starts[0]?.offset === 0 ? end : ctx.actionFrame
  const usual = ctx.normalAnimationDelay(ctx.onField, hooks.delay)
  for (const { offset, index, length, delays } of starts) {
    const delay = delays?.[hooks.delay === 'xingqiu' ? 0 : 1] ?? usual
    ctx.queueFrom(offset)
    ctx.at(offset, (c) => {
      w.normalEnd = length ? c.actionFrame + length : Math.max(w.normalEnd, end)
      w.normalStart = c.now
      w.firstNormal = index === 0
      w.startDelay = delay
    })
    ctx.at(offset + delay, (c) => stateStart(c, w, hooks))
  }
  ctx.queueFrom(0)
}

function stateStart(
  c: SimContext,
  w: NormalWatcher,
  hooks: Parameters<typeof watchAction>[4]
) {
  const clock = hooks.clock ?? c.onField
  const now = c.characterFrame(clock)
  if (!hooks.active(c) || (hooks.icd !== undefined && now - w.last < hooks.icd))
    return
  const id = ++w.tickId
  w.last = now
  hooks.fire(c)
  const tick = (c2: SimContext) => {
    if (id !== w.tickId || c2.actionFrame > w.normalEnd || !hooks.active(c2))
      return
    if (w.firstNormal && c2.now - w.normalStart < w.startDelay) return
    w.last = c2.characterFrame(clock)
    hooks.fire(c2)
    c2.atCharacter(clock, hooks.every ?? 60, tick)
  }
  c.atCharacter(clock, hooks.every ?? 60, tick)
}
