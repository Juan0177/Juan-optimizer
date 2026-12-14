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
  pendingSkillSpends,
  push,
  states,
}: {
  actionReadyAt: SimCore['actionReadyAt']
  cooldownFrames: SimTimeline['cooldownFrames']
  cooldowns: SimTimeline['cooldowns']
  kits: NonNullable<SimulationRequest['kits']>
  pendingSkillSpends: SimTimeline['pendingSkillSpends']
  push: SimTimeline['push']
  states: SimTimeline['states']
}) {
  const pending = new Map<
    string,
    { at: number; duration: number; cancelled?: () => boolean }[]
  >()
  const schedule = (
    key: string,
    at: number,
    duration: number,
    cancelled?: () => boolean
  ) => {
    const entry = { at, duration, cancelled }
    const list = pending.get(key) ?? []
    list.push(entry)
    pending.set(key, list)
    return () => {
      const left = (pending.get(key) ?? []).filter((e) => e !== entry)
      if (left.length) pending.set(key, left)
      else pending.delete(key)
    }
  }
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
    /** The cooldown an action starts at `now` (a delayed one: its spend later, a Skill's cancellable) */
    start(
      characterKey: CharacterKey,
      { key, frames, delay = 0 }: NonNullable<ActionResult['cooldown']>,
      now: number
    ) {
      const at = now + delay
      const full = `${characterKey}.${key}`
      const spend = () =>
        cooldowns.spend(full, at, cooldownFrames(key, frames, characterKey, at))
      if (!delay) return spend()
      const skill = /^skill\d*$/.test(key)
      // (a Skill's spend: a Sacrificial reset cancels it, `pendingSkillSpends`)
      const own = { cancelled: false }
      const done = schedule(
        full,
        at,
        cooldownFrames(key, frames, characterKey, at),
        skill ? () => own.cancelled : undefined
      )
      if (!skill)
        return push(at, () => {
          done()
          spend()
        })
      pendingSkillSpends.set(characterKey, own)
      push(at, () => {
        done()
        if (pendingSkillSpends.get(characterKey) === own)
          pendingSkillSpends.delete(characterKey)
        if (!own.cancelled) spend()
      })
    },
    readyAt: ((ck: CharacterKey, action, t) => {
      const base = actionReadyAt(ck, action, t)
      const cdKey = cdKeyOf(ck, action, t)
      if (!cdKey) return base
      const key = `${ck}.${cdKey}`
      const due = (pending.get(key) ?? []).filter((e) => !e.cancelled?.())
      return due.length
        ? Math.max(base, cooldowns.readyAtWith(key, t, due))
        : base
    }) as SimCore['actionReadyAt'],
  }
}
