import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamEnergyCritHit,
  TeamEnergyTimeline,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { tracedCritHits, withFavoniusCrit } from './favoniusCrit'
import type { ProgramGear, TeamProgram } from './teamProgram'
import type { TeamSetup } from './teamPrograms'
import { createTeamPrograms } from './teamPrograms'

/** A play's Favonius hits: by member, and as the attacks that a program is made for */
interface CritPlay {
  hits: Partial<Record<CharacterKey, TeamEnergyCritHit[]>>
  attacks: TeamOpt['attacks']
}

function critPlay({ rotation, opening }: TeamEnergyTimeline): CritPlay {
  const hits: CritPlay['hits'] = {}
  for (const hit of tracedCritHits([rotation, opening]).values())
    (hits[hit.characterKey] ??= []).push(hit)
  const attacks = Object.fromEntries(
    Object.entries(hits).map(([ck, own]) => [ck, own.map((h) => h.attack)])
  )
  return { hits, attacks }
}

type Chances = ReturnType<TeamProgram['crits']>

/**
 * `withFavoniusCrit` for the many builds a run checks: the formulas a play's CRIT chances come
 * from are made once per member that may hold a Favonius, then each check takes their values
 */
export function createFavoniusCrit(database: ArtCharDatabase) {
  const programOf = createTeamPrograms(database)
  const plays = new WeakMap<TeamEnergyTimeline, CritPlay>()
  const known = new WeakMap<
    TeamProgram,
    WeakMap<CritPlay, Map<CharacterKey, Chances>>
  >()
  /** Setups with a form that a program does not know: each check is made by itself */
  const failed = new WeakSet<TeamSetup>()

  function chancesFor(
    setup: TeamSetup,
    timeline: TeamEnergyTimeline,
    holders: readonly CharacterKey[],
    gear: ProgramGear
  ): Record<string, number> | undefined {
    let play = plays.get(timeline)
    if (!play) plays.set(timeline, (play = critPlay(timeline)))
    const program = programOf(setup, play.attacks, gear.weapons)
    if (!program) return undefined
    let byPlay = known.get(program)
    if (!byPlay) known.set(program, (byPlay = new WeakMap()))
    let byHolder = byPlay.get(play)
    if (!byHolder) byPlay.set(play, (byHolder = new Map()))
    const chances: Record<string, number> = {}
    for (const holder of holders) {
      let own = byHolder.get(holder)
      if (!own)
        byHolder.set(holder, (own = program.crits(play.hits[holder] ?? [])))
      Object.assign(chances, own(gear))
    }
    return chances
  }

  return (
    setup: TeamSetup,
    calculator: TeamOptEnergyCalculator,
    holders: readonly CharacterKey[],
    gear: ProgramGear
  ): TeamOptEnergyCalculator => {
    const { timeline } = calculator
    if (
      !holders.length ||
      !timeline ||
      ![timeline.rotation, timeline.opening].some((t) => t?.critHits?.length)
    )
      return calculator
    if (!failed.has(setup))
      try {
        const favoniusCrit = chancesFor(setup, timeline, holders, gear)
        if (favoniusCrit) return { ...calculator, favoniusCrit }
      } catch {
        failed.add(setup)
      }
    const { teamId, gender, settings } = setup
    return withFavoniusCrit(database, teamId, gender, calculator, holders, {
      ...settings,
      ...gear,
    })
  }
}
