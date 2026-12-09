import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimulationResult } from './simulationTypes'

const burstsPlayed = (
  characterKey: CharacterKey,
  actions: SimulationResult['actions']
) =>
  actions.filter(
    (a) => a.characterKey === characterKey && a.frameKey?.startsWith('burst')
  ).length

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
  const frames = Math.round(waits[burstsPlayed(characterKey, actions)] ?? 0)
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

const SKILL_AGAIN: RotationAction = { kind: 'skill', text: 'E' }
/** Whether an action is a Skill `skillsBeforeBurst` added */
export const isSkillAgain = (action: RotationAction) => action === SKILL_AGAIN

/**
 * The Skills a Burst short of Energy, with none on its way, has its member use again before it
 * (`SimulationRequest.energySkills`, by the member's Bursts played so far), each once it is ready
 */
export function skillsBeforeBurst(
  energySkills: SimulationRequest['energySkills'],
  characterKey: CharacterKey,
  action: RotationAction,
  actions: SimulationResult['actions']
): { characterKey: CharacterKey; action: RotationAction }[] {
  const counts = energySkills?.[characterKey]
  if (action.kind !== 'burst' || !counts) return []
  const count = Math.round(counts[burstsPlayed(characterKey, actions)] ?? 0)
  return Array.from({ length: Math.max(0, count) }, () => ({
    characterKey,
    action: SKILL_AGAIN,
  }))
}
