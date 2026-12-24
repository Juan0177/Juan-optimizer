import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { ActionResult } from './types'

/**
 * An action's cooldowns (`start`), and readiness as a block's gate or condition reads it at an
 * action's earliest cancel (`readyAt`): a cooldown that starts later (gcsim's SetCDWithDelay,
 * Chongyun's Skill 34 frames in) counted from its time, though its spend has not run yet
 */
export function createCooldownsAhead({
  actionReadyAt,
  cooldownFrames,
  cooldowns,
  kits,
  push,
  states,
}: {
  actionReadyAt: SimCore['actionReadyAt']
  cooldownFrames: SimTimeline['cooldownFrames']
  cooldowns: SimTimeline['cooldowns']
  kits: NonNullable<SimulationRequest['kits']>
  push: SimTimeline['push']
  states: SimTimeline['states']
}) {
  const cdKeyOf = (ck: CharacterKey, action: RotationAction, t: number) => {
    const kit = kits[ck]
    if (!kit) return undefined
    return kit.cooldownKey
      ? kit.cooldownKey(states.get(ck), action, t)
      : action.kind === 'skill' || action.kind === 'burst'
        ? action.kind
        : undefined
  }
  return {
    /** The cooldown an action starts at `now` (a delayed one later, unless a reset cancels a Skill's) */
    start(
      characterKey: CharacterKey,
      { key, frames, delay = 0 }: NonNullable<ActionResult['cooldown']>,
      now: number
    ) {
      const at = now + delay
      const full = `${characterKey}.${key}`
      const duration = () => cooldownFrames(key, frames, characterKey, at)
      if (!delay) return cooldowns.spend(full, at, duration())
      const later = {
        key: full,
        at,
        duration: duration(),
        cancellable: /^skill\d*$/.test(key),
      }
      cooldowns.spendLater(later)
      push(at, () => cooldowns.start(later, duration()))
    },
    readyAt: ((ck: CharacterKey, action, t) => {
      const base = actionReadyAt(ck, action, t)
      const cdKey = cdKeyOf(ck, action, t)
      if (!cdKey) return base
      return Math.max(base, cooldowns.readyAhead(`${ck}.${cdKey}`, t))
    }) as SimCore['actionReadyAt'],
  }
}
