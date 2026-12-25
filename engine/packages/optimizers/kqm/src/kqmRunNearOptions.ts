import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import { buildId, optionBuild } from './kqmArtifacts'
import type { KqmRunCatchUp } from './kqmRunCatchUp'
import type { Missed } from './kqmRunEnergyMoves'
import { bestMissed } from './kqmRunEnergyMoves'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettling, SettledTeam } from './kqmRunSettling'
import { NEAR_OPTIONS, NEAR_SHARE } from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import type { KqmBuild, KqmOption } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/**
 * Builds played with their very gear where that can tell more than the play of the gear worn now
 * (`playsOtherwise`: Max HP sets what a drain or a heal is worth, an extra hit can set off a
 * teammate's attacks): a better team before it is taken, and the ranked options near the team's
 * best or above it. Their rows then say what they really do.
 */
export function createKqmRunNearOptions(
  { builds, rankedMembers, weaponsFor }: KqmRunProblems,
  { ownPlays, rankings, searchArtifacts }: KqmRunSearches,
  { settleTeammates, teamScore }: KqmRunSettling,
  { withCatchUp }: KqmRunCatchUp,
  isLost: (ck: CharacterKey, build: KqmBuild, team?: Team) => boolean
) {
  /** The members with another build in it than now */
  const changedIn = (team: Team) =>
    (Object.keys(team) as CharacterKey[]).filter(
      (ck) => buildId(team[ck]!) !== buildId(builds[ck]!)
    )
  /** `team` as it plays itself, everyone's artifacts searched for that, the changed ones' first */
  const asItPlays = async (team: Team): Promise<SettledTeam | undefined> => {
    const next = { ...team }
    // (the replay that follows when it is taken: the same play, mostly)
    await ownPlays.of(next, { itself: 'build', toStay: true })
    const changed = changedIn(next)
    const members = Object.keys(next) as CharacterKey[]
    let score: Score | undefined
    for (const ck of [
      ...changed,
      ...members.filter((k) => !changed.includes(k)),
    ]) {
      const { weapon, sets } = next[ck]!
      const [top] = await searchArtifacts(ck, weapon, next, {
        setsList: [sets],
        setsKept: 1,
        ownSets: true,
        itself: 'build',
      })
      if (!top) return undefined
      next[ck] = top.build
      score = top.score
    }
    return score && { team: next, score }
  }
  /**
   * A better team that a look found, where it plays otherwise: what it promised on the play of the
   * gear worn now may not hold, and the rounds from there would only lead back. Undefined: it does
   * not.
   */
  const onOwnPlay = async (missed: Missed): Promise<Missed | undefined> => {
    const { ck } = missed
    const next: Team = { ...builds, ...missed.team, [ck]: missed.build }
    const current = await teamScore(builds)
    if (
      !current ||
      !changedIn(next).some((k) => ownPlays.playsOtherwise(k, next[k]!))
    )
      return missed
    const real = await asItPlays(next)
    if (!real || !better(real.score, current)) return undefined
    const { [ck]: build, ...team } = real.team
    return { ck, build: build!, gain: gainOver(real.score, current), team }
  }

  const nearOptions = (total: number) =>
    rankedMembers
      .flatMap(({ characterKey: ck }) => {
        const allowed = weaponsFor(ck, builds)
        const { sets = [], weapons = [] } = rankings[ck] ?? {}
        return [...sets, ...weapons]
          .filter(
            (o) =>
              !o.unmet &&
              !o.compare &&
              !o.takenFrom &&
              o.total >= total * (1 - NEAR_SHARE) &&
              allowed.some((w) => w.key === o.weapon.key) &&
              ownPlays.playsOtherwise(ck, o)
          )
          .map((option) => ({ ck, option }))
      })
      .sort((a, b) => b.option.total - a.option.total)
      .slice(0, NEAR_OPTIONS)

  /** The best of them that beats the team's builds */
  const missedNearOption = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const judge = async (
      ck: CharacterKey,
      option: KqmOption
    ): Promise<Missed | undefined> => {
      const [top] = await searchArtifacts(
        ck,
        option.weapon,
        { ...builds, [ck]: optionBuild(option) },
        {
          setsList: [option.sets],
          setsKept: 1,
          ownSets: true,
          itself: 'build',
        }
      )
      if (!top) return undefined
      const { build } = top
      const withTeam = await settleTeammates(ck, build, builds, {
        itself: 'build',
        found: top,
      })
      const score = withTeam?.score ?? top.score
      const team = withTeam?.team
      delete option.layout
      delete option.team
      Object.assign(option, build, {
        total: score.total,
        unmet: score.deficit > current.deficit + DEFICIT_TOL,
        ...(team && Object.keys(team).length && { team }),
      })
      if (!better(score, current) || isLost(ck, build, team)) return undefined
      return { ck, build, gain: gainOver(score, current), team }
    }
    const near = nearOptions(current.total)
    const missed = bestMissed(
      await runBounded(
        near.map(
          ({ ck, option }) =>
            () =>
              judge(ck, option)
        ),
        ADOPTION_CONCURRENCY
      )
    )
    // (one taken: they are ranked again)
    if (!missed)
      for (const ck of new Set(near.map((n) => n.ck))) {
        const { sets, weapons } = rankings[ck]!
        await withCatchUp(ck, sets)
        await withCatchUp(ck, weapons)
      }
    return missed
  }
  return { asItPlays, missedNearOption, onOwnPlay }
}

export type KqmRunNearOptions = ReturnType<typeof createKqmRunNearOptions>
