import { calibrateDirectStats } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'

type BuildCharacter = NonNullable<BuildTc['character']>
/** A character's constellation and talents, as a build or the character page has them */
export type CharacterLevels = Pick<BuildCharacter, 'constellation' | 'talent'>

const sameTalents = (
  a: CharacterLevels['talent'],
  b: CharacterLevels['talent']
) => a.auto === b.auto && a.skill === b.skill && a.burst === b.burst

/**
 * A member's own build (entered stats, an Enka import, a team link's) against the character page:
 * both sides' constellation and talents when they differ, else none
 */
export function buildCharacterGap(
  build: Pick<BuildTc, 'character'> | undefined,
  page: CharacterLevels | undefined
) {
  const own = build?.character
  if (!own || !page) return undefined
  const constellation = own.constellation !== page.constellation
  const talents = !sameTalents(own.talent, page.talent)
  if (!constellation && !talents) return undefined
  return { build: own as CharacterLevels, page, constellation, talents }
}

/**
 * The build at the character page's constellation and talents; entered stats are matched to their
 * totals again (none when they can't be)
 */
export function withPageCharacter(
  database: ArtCharDatabase,
  build: BuildTc,
  page: CharacterLevels
): BuildTc | undefined {
  if (!build.character) return undefined
  const next: BuildTc = {
    ...build,
    character: {
      ...build.character,
      constellation: page.constellation,
      talent: { ...page.talent },
    },
  }
  if (!build.directStats) return next
  const directStats = calibrateDirectStats(
    database,
    next,
    build.directStats.totals
  )
  return directStats ? { ...next, directStats } : undefined
}
