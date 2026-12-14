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

const SKILL_AGAIN: RotationAction = { kind: 'skill', text: 'E' }
const skillsAgain = new WeakMap<RotationAction, RotationAction>()
const added = new WeakSet<RotationAction>([SKILL_AGAIN])
/** Whether an action is a Skill `skillsBefore` added */
export const isSkillAgain = (action: RotationAction) => added.has(action)
/** A written Skill used again: held or tapped as written, never optional */
const skillAgain = (written: RotationAction) => {
  let skill = skillsAgain.get(written)
  if (!skill) {
    skill = {
      kind: 'skill',
      text: written.hold ? 'hE' : 'E',
      ...(written.hold && { hold: true }),
      ...(written.stacks !== undefined && { stacks: written.stacks }),
      ...(written.recast && { recast: true }),
    }
    skillsAgain.set(written, skill)
    added.add(skill)
  }
  return skill
}

/**
 * The energy timeline replay's plan for each member's Bursts (`SimulationRequest.energyWaits`,
 * `energySkills`, `energySkips`), by their attempts in the order they come: the Bursts played and
 * the optional ones left out for Energy
 */
export function createEnergyPlan({
  energyWaits,
  energySkills,
  energySkips,
}: Pick<SimulationRequest, 'energyWaits' | 'energySkills' | 'energySkips'>) {
  const skipped = new Map<CharacterKey, number>()
  const attempt = (
    characterKey: CharacterKey,
    actions: SimulationResult['actions']
  ) => burstsPlayed(characterKey, actions) + (skipped.get(characterKey) ?? 0)
  const willSkip = (
    characterKey: CharacterKey,
    action: RotationAction,
    actions: SimulationResult['actions'],
    fallback: boolean,
    extraBursts = 0
  ) =>
    action.kind === 'burst' &&
    (!!action.optional || fallback) &&
    !!energySkips?.[characterKey]?.includes(
      attempt(characterKey, actions) + extraBursts
    )
  return {
    /** Read-only check whether an optional Burst would be skipped for Energy (no counter mutation) */
    wouldSkip: willSkip,
    /**
     * An optional Burst ("Q?"), or one played as a fallback ("tE/Q"), the replay found short of
     * Energy: left out as one not ready
     */
    skips(
      characterKey: CharacterKey,
      action: RotationAction,
      actions: SimulationResult['actions'],
      fallback: boolean,
      extraBursts = 0
    ) {
      if (!willSkip(characterKey, action, actions, fallback, extraBursts))
        return false
      skipped.set(characterKey, (skipped.get(characterKey) ?? 0) + 1)
      return true
    },
    /**
     * A Burst short of Energy waits for it, what is scheduled meanwhile still landing; the wait
     * is a stall marked `energy`
     */
    waitFor(
      {
        live,
        events,
        runUntil,
      }: Pick<SimTimeline, 'live' | 'events' | 'runUntil'>,
      characterKey: CharacterKey,
      action: RotationAction,
      actions: SimulationResult['actions'],
      stalled: NonNullable<SimulationResult['stallSpans']>
    ) {
      const waits = energyWaits?.[characterKey]
      if (action.kind !== 'burst' || !waits) return
      const frames = Math.round(waits[attempt(characterKey, actions)] ?? 0)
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
    },
    /**
     * The Skills a Burst short of Energy, with none on its way, has its member use again before
     * it, each once it is ready: as the member last wrote it before the Burst (`written`, before
     * the Burst's place `at`; a held one held again), else tapped
     */
    skillsBefore(
      characterKey: CharacterKey,
      action: RotationAction,
      actions: SimulationResult['actions'],
      written: readonly {
        characterKey: CharacterKey
        action: RotationAction
      }[],
      at: number
    ): { characterKey: CharacterKey; action: RotationAction }[] {
      const counts = energySkills?.[characterKey]
      if (action.kind !== 'burst' || !counts) return []
      const count = Math.round(counts[attempt(characterKey, actions)] ?? 0)
      if (count <= 0) return []
      let last: RotationAction | undefined
      for (let j = at - 1; j >= 0 && !last; j--)
        if (
          written[j].characterKey === characterKey &&
          written[j].action.kind === 'skill'
        )
          last = written[j].action
      const skill = last ? skillAgain(last) : SKILL_AGAIN
      return Array.from({ length: count }, () => ({
        characterKey,
        action: skill,
      }))
    },
  }
}
