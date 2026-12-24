// juanlab: three teams for Stygian Onslaught, which teams to look for next
import type {
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { Trio } from './types'

/** Look for a team of `main` for a boss, without these characters */
export interface Ask {
  boss: number
  main: CharacterKey
  without: LocationCharacterKey[]
}

/**
 * What to look for next, the most needed first. No trio: a team of each main. Else, for the boss
 * without a team, then the one that takes the longest and so on, a team of each main that the other
 * two teams leave free (the one it has now first), without their characters
 */
export function asks(
  trio: Trio | undefined,
  mains: readonly CharacterKey[]
): Ask[] {
  if (!trio) return mains.map((main) => ({ boss: 0, main, without: [] }))
  // (the longest first: those over the limit come before those within it)
  const need = trio.teams
    .map((team, boss) => ({
      boss,
      seconds: team?.seconds[boss] ?? Number.POSITIVE_INFINITY,
    }))
    .sort((a, b) => (a.seconds === b.seconds ? 0 : b.seconds - a.seconds))
  return need.flatMap(({ boss }) => {
    const without = [
      ...new Set(
        trio.teams.flatMap((t, i) => (t && i !== boss ? t.characters : []))
      ),
    ].sort()
    const own = trio.teams[boss]?.main
    return mains
      .filter((main) => !without.includes(charKeyToLocCharKey(main)))
      .sort((a, b) => Number(b === own) - Number(a === own))
      .map((main) => ({ boss, main, without }))
  })
}
