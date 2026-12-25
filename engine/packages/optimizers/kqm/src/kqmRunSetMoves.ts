import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import type { KqmRunEnergyMoves, Missed } from './kqmRunEnergyMoves'
import type { KqmRunNearOptions } from './kqmRunNearOptions'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling, SettledTeam } from './kqmRunSettling'
import {
  NEAR_GIVEN,
  NEAR_HAND_OVERS,
  NEAR_SHARE,
  teamSet,
} from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import type { KqmBuild } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/**
 * A 4-piece set handed to a teammate. One whose effect the team shares and does not stack (Heart
 * of the Furnace's) is worth most on whoever keeps it up, but one member's step never moves it:
 * taking it alone doubles it, giving it up alone loses it.
 */
export function createKqmRunSetMoves(
  { optimized, played }: KqmRunSettings,
  { builds, spaces }: KqmRunProblems,
  { searchArtifacts }: KqmRunSearches,
  {
    settleFavDeficits,
    teamScore,
    withCritTuned,
  }: Pick<KqmRunSettling, 'settleFavDeficits' | 'teamScore' | 'withCritTuned'>,
  { asItPlays }: Pick<KqmRunNearOptions, 'asItPlays'>,
  { otherWeapons }: Pick<KqmRunEnergyMoves, 'otherWeapons'>,
  isLost: (ck: CharacterKey, build: KqmBuild, team?: Team) => boolean
) {
  const members = optimized.map((m) => m.characterKey)

  /** Whether a set does something for others too, or in the rotation: else anyone can take it as well */
  const isShared = (set: ArtifactSetKey) =>
    teamSet(set) ||
    Object.values(played.value?.gearAnswers ?? {}).some((answers) =>
      Object.keys(answers ?? {}).some((question) =>
        question.startsWith(`${set}#`)
      )
    )

  type HandOver = SettledTeam & { from: CharacterKey }

  /**
   * The member who gave its set up searches its own sets again. The set that gives the most of
   * those that leave someone short of Energy Recharge counts as well, once they have made up for it.
   */
  const afterGiving = async (
    from: CharacterKey,
    weapon: KqmBuild['weapon'],
    next: Team,
    current: Score
  ): Promise<HandOver | undefined> => {
    const found = await searchArtifacts(from, weapon, next)
    const [short] = found
      .filter(
        ({ score }) =>
          score.deficit > DEFICIT_TOL && score.total > current.total
      )
      .sort((a, b) => b.score.total - a.score.total)
    const [top] = found
    const best = top && {
      from,
      team: { ...next, [from]: top.build },
      score: top.score,
    }
    if (!short) return best
    const team = { ...next, [from]: short.build }
    const score = await settleFavDeficits(team, from)
    return score && better(score, best.score) ? { from, team, score } : best
  }

  /**
   * The team with each such set handed to each teammate: the teammate wears it (its weapon kept, its
   * artifacts searched with it), then the member who wore it goes on without it (`afterGiving`, its
   * weapon kept)
   */
  const handOvers = (current: Score): (() => Promise<HandOver | undefined>)[] =>
    members.flatMap((from) => {
      const own = builds[from]!
      const [[set, count] = []] = Object.entries(own.sets) as [
        ArtifactSetKey,
        number,
      ][]
      if (!set || count !== 4 || !isShared(set)) return []
      return members
        .filter(
          (to) =>
            to !== from &&
            builds[to]!.sets[set] !== 4 &&
            spaces.get(to)?.four.includes(set)
        )
        .map((to) => async () => {
          const [taken] = await searchArtifacts(
            to,
            builds[to]!.weapon,
            builds,
            {
              setsList: [own.sets],
              setsKept: 1,
            }
          )
          if (!taken) return undefined
          return afterGiving(
            from,
            own.weapon,
            { ...builds, [to]: taken.build },
            current
          )
        })
    })

  /** Hand-overs a little behind the team, with the other best weapons of who gave its set up */
  const withOtherWeapons = (
    found: readonly HandOver[],
    current: Score
  ): (() => Promise<HandOver | undefined>)[] =>
    found
      .filter(({ score }) => score.total >= current.total * (1 - NEAR_GIVEN))
      .flatMap(({ from, team }) =>
        otherWeapons(
          from,
          (key, unmet) => unmet || key === builds[from]!.weapon.key
        ).map(
          (weapon) => () =>
            afterGiving(
              from,
              weapon,
              { ...team, [from]: builds[from]! },
              current
            )
        )
      )

  /**
   * The best such hand-over that beats the team's builds. One a little behind them can too: with
   * another weapon for who gave its set up, or with everyone's artifacts searched for it as the
   * rotation plays with it and a Favonius holder's CRIT settled for the team.
   */
  const missedHandoff = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const asMissed = (ck: CharacterKey, { team, score }: SettledTeam) => {
      const { [ck]: build, ...others } = team
      return {
        ck,
        build: build!,
        gain: gainOver(score, current),
        team: others,
      }
    }
    const isNear = ({ deficit, total }: Score) =>
      deficit <= DEFICIT_TOL && total >= current.total * (1 - NEAR_SHARE)
    const bestFirst = async (tasks: ReturnType<typeof handOvers>) =>
      (await runBounded(tasks, ADOPTION_CONCURRENCY))
        .flatMap((own) =>
          !own || isLost(own.from, own.team[own.from]!, own.team) ? [] : [own]
        )
        .sort((a, b) => gainOver(b.score, current) - gainOver(a.score, current))
    const found = await bestFirst(handOvers(current))
    let best = found.find(({ score }) => better(score, current))
    if (!best)
      best = (await bestFirst(withOtherWeapons(found, current))).find(
        ({ score }) => better(score, current)
      )
    if (best) return asMissed(best.from, best)
    const near = found.filter(({ score }) => isNear(score))
    const played = await runBounded(
      near.slice(0, NEAR_HAND_OVERS).map(({ from, team }) => async () => {
        const own = await asItPlays(team)
        if (!own) return undefined
        const tuned =
          !better(own.score, current) &&
          isNear(own.score) &&
          (await withCritTuned(own.team))
        return { from, real: tuned || own }
      }),
      ADOPTION_CONCURRENCY
    )
    for (const own of played)
      if (own && better(own.real.score, current))
        return asMissed(own.from, own.real)
    return undefined
  }

  return { missedHandoff }
}
