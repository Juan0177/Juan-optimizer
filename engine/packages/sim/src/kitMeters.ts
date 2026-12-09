import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimCore } from './simCore'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'

/*
 * The gauges kits keep, on the timeline (only shown, never conditionals): a Natlan member's
 * Nightsoul points and each kit's `meters`
 */

const NIGHTSOUL_ABOUT =
  "What the member's Nightsoul's Blessing runs on: their kit gains the points, and spends or drains them in the Blessing."

/**
 * Reads the kits' meters and Natlan members' Nightsoul points (`KitModel.nightsoul`, in whole
 * points) on every frame as time moves (the timeline's `meters.sample`, before each event): each
 * one is recorded only as it changes, so a meter that moves on its own between events (a drain, a
 * ticker) reads true without events of its own
 */
export function sampleKitMeters(
  {
    live,
    meters,
    setResource,
    states,
  }: Pick<SimTimeline, 'live' | 'meters' | 'setResource' | 'states'>,
  { nightsoulCtx }: Pick<SimCore, 'nightsoulCtx'>,
  members: CharacterKey[],
  kits: NonNullable<SimulationRequest['kits']>
) {
  const metered = members.filter((m) => kits[m]?.meters || kits[m]?.nightsoul)
  if (!metered.length) return
  let sampledTo = 0
  meters.sample = (t) => {
    if (!live.resourcePolling) return
    // (the last frame again: what an event changed on it)
    for (let frame = sampledTo; frame <= t; frame++)
      for (const m of metered) {
        const kit = kits[m]!
        const ctx = nightsoulCtx(frame, m)
        const state = states.get(m)
        const nightsoul = kit.nightsoul?.(ctx, state)
        if (nightsoul?.max)
          setResource(
            frame,
            m,
            'Nightsoul points',
            Math.round(nightsoul.points),
            {
              max: nightsoul.max,
              about: NIGHTSOUL_ABOUT,
            }
          )
        for (const meter of kit.meters?.(ctx, state) ?? [])
          setResource(frame, m, meter.name, meter.value, {
            max: meter.max,
            ...(meter.text !== undefined && { text: meter.text }),
            ...(meter.about !== undefined && { about: meter.about }),
          })
      }
    sampledTo = Math.max(sampledTo, t)
  }
}
