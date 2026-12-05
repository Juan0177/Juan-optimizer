import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'

/**
 * A Burst short of Energy waits for it (`SimulationRequest.energyWaits`, by the member's Bursts
 * played so far), what is scheduled meanwhile still landing; the wait is a stall marked `energy`
 */
export function waitForEnergy(
  { live, events, runUntil }: Pick<SimTimeline, 'live' | 'events' | 'runUntil'>,
  energyWaits: SimulationRequest['energyWaits'],
  characterKey: CharacterKey,
  action: RotationAction,
  actions: SimulationResult['actions'],
  stalled: NonNullable<SimulationResult['stallSpans']>
) {
  const waits = energyWaits?.[characterKey]
  if (action.kind !== 'burst' || !waits) return
  const played = actions.filter(
    (a) => a.characterKey === characterKey && a.frameKey?.startsWith('burst')
  ).length
  const frames = Math.round(waits[played] ?? 0)
  if (frames <= 0) return
  const from = live.now
  const until = from + frames
  while (live.now < until) {
    live.now = Math.max(
      live.now + 1,
      Math.min(until, ...events.map((e) => e.t))
    )
    runUntil(live.now, true)
  }
  live.now = until
  stalled.push({
    label: `${characterKey} ${action.text}`,
    t: from,
    frames,
    energy: true,
  })
}
