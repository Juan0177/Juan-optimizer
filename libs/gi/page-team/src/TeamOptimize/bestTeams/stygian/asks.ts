// juanlab: three teams for Stygian Onslaught, which teams to look for next
import type {
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { byId, fits, knownSeconds } from './trio'
import type { TimedTeam, Trio } from './types'
import { BOSS_SECONDS } from './types'

/** Look for a team of `main` for a boss, without these characters */
export interface Ask {
  boss: number
  main: CharacterKey
  without: LocationCharacterKey[]
}

/** An ask that finds the same teams, whatever the boss (but for one only some teams can beat) */
const sameAs = (
  { boss, main, without }: Ask,
  isPicky: (boss: number) => boolean
) => [isPicky(boss) ? boss : '', main, ...without].join('|')

/**
 * What to look for next, the most needed first. No trio: a team of each main (`boss` says nothing
 * then). Else, for the boss without a team, then the one that takes the longest and so on, a team of
 * each main that the other two teams leave free (the one it has now first), without their characters.
 * A main one of those two has as a support is not free: for a boss not beaten, that team is then asked
 * again without it; and once such a team is known, first the main's own team beside it. (That team is
 * mostly slower than the one it replaces, so the trio takes it only when the main's own is there too.)
 * Nothing is asked twice. `teams`: every team tried; `isPicky`: whether only some can beat a boss
 */
export function asks(
  trio: Trio | undefined,
  mains: readonly CharacterKey[],
  teams: readonly TimedTeam[],
  isPicky: (boss: number) => boolean = () => false
): Ask[] {
  if (!trio) return mains.map((main) => ({ boss: 0, main, without: [] }))
  /** The characters of the teams of the bosses but these */
  const heldBut = (...bosses: number[]) =>
    trio.teams.flatMap((t, i) => (t && !bosses.includes(i) ? t.characters : []))
  const askOf = (
    boss: number,
    main: CharacterKey,
    without: LocationCharacterKey[]
  ): Ask => ({ boss, main, without: [...new Set(without)].sort() })

  /** The fastest team of `main` for the boss `other` that leaves `support` free and goes with the third */
  const fastestWithout = (
    support: LocationCharacterKey,
    main: CharacterKey,
    boss: number,
    other: number
  ) => {
    const third = trio.teams.filter((t, i) => t && i !== boss && i !== other)
    return teams
      .flatMap((team) => {
        const seconds = knownSeconds(team, other)
        return seconds !== undefined &&
          team.main === main &&
          !team.characters.includes(support) &&
          third.every((t) => fits(team, t!))
          ? [{ team, seconds }]
          : []
      })
      .sort((a, b) => a.seconds - b.seconds || byId(a.team.id, b.team.id))[0]
      ?.team
  }

  // (the longest first: those over the limit come before those within it)
  const need = trio.teams
    .map((team, boss) => ({
      boss,
      seconds: knownSeconds(team, boss) ?? Number.MAX_VALUE,
    }))
    .sort((a, b) => b.seconds - a.seconds)
  const found = need.flatMap(({ boss, seconds }) => {
    const held = heldBut(boss)
    const own = trio.teams[boss]?.main
    const free = mains
      .filter((main) => !held.includes(charKeyToLocCharKey(main)))
      .sort((a, b) => Number(b === own) - Number(a === own))
      .map((main) => askOf(boss, main, held))
    if (seconds <= BOSS_SECONDS) return free
    const freeing = mains.flatMap((main) => {
      const support = charKeyToLocCharKey(main)
      return trio.teams.flatMap((team, other) => {
        if (
          !team ||
          other === boss ||
          !team.characters.includes(support) ||
          charKeyToLocCharKey(team.main) === support
        )
          return []
        const third = heldBut(boss, other)
        const freed = fastestWithout(support, team.main, boss, other)
        return [
          ...(freed
            ? [askOf(boss, main, [...freed.characters, ...third])]
            : []),
          askOf(other, team.main, [support, ...third]),
        ]
      })
    })
    return [...free, ...freeing]
  })
  const asked = new Set<string>()
  return found.filter((ask) => {
    const key = sameAs(ask, isPicky)
    return !asked.has(key) && asked.add(key)
  })
}
