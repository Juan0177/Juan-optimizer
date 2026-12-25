import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { BuffContext } from './data'
import type { TeamProgram, TeamProgramSettings } from './teamProgram'
import { createTeamProgram } from './teamProgram'
import { addBuffStates } from './teamProgramPlay'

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

/** A program, with the rotations it is known to be for or not */
interface KnownProgram {
  program: TeamProgram | undefined
  covers: WeakMap<TeamOpt['attacks'], boolean>
}

interface SetupWork {
  known?: KnownProgram
  /** What its program is for: these weapons, and the states of all the rotations' buffs so far */
  weapons: Map<CharacterKey, ICachedWeapon[]>
  states: Map<string, BuffContext>
}

const sameWeapon = (a: ICachedWeapon, b: ICachedWeapon) =>
  a.key === b.key &&
  a.refinement === b.refinement &&
  a.level === b.level &&
  a.ascension === b.ascension

/**
 * A run's team programs: one per setup for all the rotations whose buffs it has every state of,
 * and for one that it does not another in its place, with that one's states as well
 */
export function createTeamPrograms(database: ArtCharDatabase) {
  const kept = new Map<TeamSetup, SetupWork>()

  function workOf(setup: TeamSetup): SetupWork {
    let work = kept.get(setup)
    if (work) kept.delete(setup)
    else
      work = {
        weapons: new Map(
          Object.entries(setup.weapons) as [CharacterKey, ICachedWeapon[]][]
        ),
        states: new Map(),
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
      work.known = undefined
    }
    if (!work.known || !isFor(work.known, attacks)) {
      addBuffStates(work.states, attacks)
      const program = createTeamProgram(
        database,
        setup.teamId,
        setup.gender,
        setup.settings,
        Object.fromEntries(work.weapons),
        work.states
      )
      work.known = { program, covers: new WeakMap([[attacks, true]]) }
    }
    return work.known.program
  }
}
