import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { endString } from './chargedAttacks'
import type { RotationAction } from './parse'
import type { createPlayer } from './playerSkill'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { FPS } from './types'

/** A frame count to use: a non-number (NaN, Infinity) would never end a wait or an action */
const finiteFrames = (frames: number) => (Number.isFinite(frames) ? frames : 0)

/** Plays the written waits ("W1.5", a walk, a shard picked up) */
export function createWaits(
  { live, states }: SimTimeline,
  { ctxAt, gearFx }: SimCore,
  {
    frameOverrides,
    kits,
    player,
  }: {
    frameOverrides: NonNullable<SimulationRequest['frameOverrides']>
    kits: NonNullable<SimulationRequest['kits']>
    player: ReturnType<typeof createPlayer>
  }
) {
  const waits: SimulationResult['actions'] = []
  const wait = (
    characterKey: CharacterKey,
    action: RotationAction,
    { index, openerIndex }: { index?: number; openerIndex?: number }
  ) => {
    const kit = kits[characterKey]
    live.lastNormalActor = undefined
    if (action.walk) player?.goesOn()
    else player?.waits()
    // a walk ends the Normal Attack string (as any action but an attack); idle time does not
    if (action.walk) {
      endString(live)
      live.doing = { action, until: Number.POSITIVE_INFINITY }
    }
    if (live.currentAction)
      live.currentAction.waitFrom = action.walk
        ? undefined
        : (live.currentAction.waitFrom ?? live.now)
    const defaultFrames = finiteFrames(Math.round((action.count ?? 0) * FPS))
    // (a length that is not a number would never end the wait: 0 instead)
    const frames = finiteFrames(
      Math.max(
        0,
        (index === undefined ? undefined : frameOverrides[index]) ??
          defaultFrames
      )
    )
    waits.push({
      characterKey,
      text: action.text,
      start: live.now,
      frames,
      index,
      ...(openerIndex !== undefined && { openerIndex }),
      ...(action.outOfRange && { outOfRange: true }),
      defaultFrames,
    })
    const during = kit?.waitDuring?.(states.get(characterKey), live.now)
    if (during) waits[waits.length - 1].during = during
    kit?.onWait?.(
      ctxAt(live.now, characterKey),
      states.get(characterKey),
      frames,
      action
    )
    // "PU": a Crystallize shard picked up by the member on the field (gcsim's pick_up_crystallize)
    if (action.shard)
      gearFx.pickShard(
        ctxAt(live.now, live.onField),
        live.onField,
        action.shard === 'any' ? undefined : action.shard
      )
    live.now += frames
  }
  return { waits, wait }
}
