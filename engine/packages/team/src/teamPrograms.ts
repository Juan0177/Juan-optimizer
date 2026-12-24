import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { TeamProgram, TeamProgramSettings } from './teamProgram'
import { createTeamProgram } from './teamProgram'

/**
 * What a run's calculations share: the team as it is set up, and all it may hold. Work is kept by
 * the object itself: the same setup is the same object.
 */
export interface TeamSetup {
  teamId: string
  gender: GenderKey
  settings: TeamProgramSettings
  /** Every weapon each member may hold */
  weapons: Partial<Record<CharacterKey, ICachedWeapon[]>>
}

/** Setups whose programs are kept */
const SETUPS_KEPT = 2
/** Programs kept for a setup, the ones used latest */
const PROGRAMS_KEPT = 6

/** A program, with the rotations it is known to be for or not */
interface KnownProgram {
  program: TeamProgram | undefined
  covers: WeakMap<TeamOpt['attacks'], boolean>
}

interface SetupWork {
  /** The one used latest first */
  programs: KnownProgram[]
  /** The weapons they are for */
  weapons: Map<CharacterKey, ICachedWeapon[]>
}

const sameWeapon = (a: ICachedWeapon, b: ICachedWeapon) =>
  a.key === b.key &&
  a.refinement === b.refinement &&
  a.level === b.level &&
  a.ascension === b.ascension

/**
 * A run's team programs: one per setup for all the rotations whose buffs it has every state of,
 * another for one that it does not (with only that one's own states: less to calculate)
 */
export function createTeamPrograms(database: ArtCharDatabase) {
  const kept = new Map<TeamSetup, SetupWork>()

  function workOf(setup: TeamSetup): SetupWork {
    let work = kept.get(setup)
    if (work) kept.delete(setup)
    else
      work = {
        programs: [],
        weapons: new Map(
          Object.entries(setup.weapons) as [CharacterKey, ICachedWeapon[]][]
        ),
      }
    kept.set(setup, work)
    if (kept.size > SETUPS_KEPT) kept.delete(kept.keys().next().value!)
    return work
  }
  const isFor = (
    { program, covers }: KnownProgram,
    play: TeamOpt['attacks']
  ) => {
    let known = covers.get(play)
    if (known === undefined)
      covers.set(play, (known = !program || program.covers(play)))
    return known
  }

  return (
    setup: TeamSetup,
    attacks: TeamOpt['attacks'],
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ): TeamProgram | undefined => {
    const work = workOf(setup)
    for (const [ck, weapon] of Object.entries(weapons) as [
      CharacterKey,
      ICachedWeapon,
    ][]) {
      const own = work.weapons.get(ck) ?? []
      if (own.some((w) => sameWeapon(w, weapon))) continue
      work.weapons.set(ck, [...own, weapon])
      work.programs = []
    }
    let known = work.programs.find((p) => isFor(p, attacks))
    if (!known) {
      const program = createTeamProgram(
        database,
        setup.teamId,
        setup.gender,
        setup.settings,
        Object.fromEntries(work.weapons),
        attacks
      )
      known = { program, covers: new WeakMap([[attacks, true]]) }
    }
    work.programs = [
      known,
      ...work.programs.filter((other) => other !== known),
    ].slice(0, PROGRAMS_KEPT)
    return known.program
  }
}
