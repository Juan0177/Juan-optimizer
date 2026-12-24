import { calibrateDirectStats } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'

/** A character's level, constellation and talents, as a build or its page has them */
export type CharacterLevels = NonNullable<BuildTc['character']>
/** Whose levels a theorycraft build is played at: its own, or its character's */
export type LevelsOf = 'build' | 'character'

/** A build's own levels beside its character's, whose are played, and what differs */
export interface LevelsChoice extends Record<LevelsOf, CharacterLevels> {
  at: LevelsOf
  differs: { level: boolean; constellation: boolean; talents: boolean }
}

function differences(a: CharacterLevels, b: CharacterLevels) {
  const differs = {
    level: a.level !== b.level || a.ascension !== b.ascension,
    constellation: a.constellation !== b.constellation,
    talents: (['auto', 'skill', 'burst'] as const).some(
      (key) => a.talent[key] !== b.talent[key]
    ),
  }
  return Object.values(differs).some(Boolean) ? differs : undefined
}

/**
 * The choice between a theorycraft build's own levels (a team link's, an Enka import's, the ones
 * its stats were entered at) and its character's; none when they agree, or it has none of its own
 */
export function levelsChoice(
  build: Pick<BuildTc, 'character' | 'keptCharacter'> | undefined,
  character: CharacterLevels | undefined
): LevelsChoice | undefined {
  const own = build?.character ?? build?.keptCharacter
  const differs = own && character && differences(own, character)
  if (!differs) return undefined
  return {
    at: build?.character ? 'build' : 'character',
    build: own,
    character,
    differs,
  }
}

/** The build put on its own levels or its character's; its own are kept to go back to */
export function switchLevels<
  B extends Pick<BuildTc, 'character' | 'keptCharacter'>,
>(build: B, at: LevelsOf, character: CharacterLevels): B {
  const own = build.character ?? build.keptCharacter
  if (at === 'character')
    return { ...build, character: undefined, keptCharacter: own }
  const { level, ascension, constellation, talent } = own ?? character
  return {
    ...build,
    character: { level, ascension, constellation, talent: { ...talent } },
    keptCharacter: undefined,
  }
}

/** `switchLevels` for a saved build: entered stats matched to their totals again (none if they can't be) */
export function buildAtLevels(
  database: ArtCharDatabase,
  build: BuildTc,
  at: LevelsOf
): BuildTc | undefined {
  const character = database.chars.get(build.characterKey)
  if (!character) return undefined
  const next = switchLevels(build, at, character)
  if (!build.directStats) return next
  const directStats = calibrateDirectStats(
    database,
    next,
    build.directStats.totals
  )
  return directStats ? { ...next, directStats } : undefined
}
