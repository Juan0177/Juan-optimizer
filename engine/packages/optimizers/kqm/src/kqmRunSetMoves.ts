import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import type { Missed } from './kqmRunEnergyMoves'
import type { KqmRunNearOptions } from './kqmRunNearOptions'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling, SettledTeam } from './kqmRunSettling'
import { NEAR_HAND_OVERS, NEAR_SHARE, teamSet } from './kqmSearchSizes'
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

  /**
   * The team with each such set handed to each teammate: the teammate wears it (its weapon kept, its
   * artifacts searched with it), then the member who wore it searches its own sets again (its
   * weapon kept). The set that gives the most of those that leave someone short of Energy Recharge
   * counts as well, once they have made up for it.
   */
  const handOvers = (
    current: Score
  ): (() => Promise<(SettledTeam & { from: CharacterKey }) | undefined>)[] =>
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
          const next = { ...builds, [to]: taken.build }
          const found = await searchArtifacts(from, own.weapon, next)
          const [short] = found
            .filter(
              ({ score }) =>
                score.deficit > DEFICIT_TOL && score.total > current.total
            )
            .sort((a, b) => b.score.total - a.score.total)
          const [top] = found
          let best = top && {
            from,
            team: { ...next, [from]: top.build },
            score: top.score,
          }
          if (short) {
            const team = { ...next, [from]: short.build }
            const score = await settleFavDeficits(team, from)
            if (score && better(score, best.score)) best = { from, team, score }
          }
          return best
        })
    })

  /**
   * The best such hand-over that beats the team's builds. One a little behind them can too, with
   * everyone's artifacts searched for it as the rotation plays with it, and a Favonius holder's
   * CRIT settled for the team.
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
    const found = (await runBounded(handOvers(current), ADOPTION_CONCURRENCY))
      .flatMap((own) =>
        !own || isLost(own.from, own.team[own.from]!, own.team) ? [] : [own]
      )
      .sort((a, b) => gainOver(b.score, current) - gainOver(a.score, current))
    const best = found.find(({ score }) => better(score, current))
    if (best) return asMissed(best.from, best)
    const near = found.filter(({ score }) => isNear(score))
    for (const { from, team } of near.slice(0, NEAR_HAND_OVERS)) {
      const played = await asItPlays(team)
      if (!played) continue
      const real =
        !better(played.score, current) && isNear(played.score)
          ? ((await withCritTuned(played.team)) ?? played)
          : played
      if (better(real.score, current)) return asMissed(from, real)
    }
    return undefined
  }

  return { missedHandoff }
}
