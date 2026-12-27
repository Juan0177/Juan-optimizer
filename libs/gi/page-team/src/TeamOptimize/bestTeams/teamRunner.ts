// juanlab: find the best teams, one team's run: set up once, its TC builds shared with the next ones
import type {
  KqmBuild,
  KqmResult,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  compareTeamKqm,
  kqmBuildWorkers,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import { kqmStandardId } from '@genshin-optimizer/gi/solver'
import type { candidateTeams } from './candidates'
import type { CandidateTeam, NoTeam, SearchSetting } from './candidateTeam'
import { prepareTeam } from './candidateTeam'
import type { Stage } from './searchClock'
import type { BestTeamRow } from './searchRows'
import { rowOf } from './searchRows'
import { ESTIMATE_RUN, FULL_RUN } from './searchSizes'
import type { SkippedBursts } from './uncharged'
import {
  moreSkipped,
  RAREST_BURST,
  sameSkipped,
  unchargedOf,
} from './uncharged'

export type Candidate = Awaited<
  ReturnType<typeof candidateTeams>
>['candidates'][number]

interface MadeRow {
  kind: 'row'
  row: BestTeamRow
  team: CandidateTeam
}
export type RunOutcome =
  | MadeRow
  | { kind: 'dropped'; why: NoTeam | 'failed' }
  | { kind: 'cancelled' }

const isBuilt = ({ sources }: CandidateTeam) =>
  Object.values(sources).some((s) => s.kind === 'own' && s.from === 'free')

/** A shared TC build's key: it never crosses standards or constellations */
export const tcCacheKey = (
  characterKey: CharacterKey,
  standard: KqmStandard,
  constellation: number
): string => `${characterKey}|C${constellation}|${kqmStandardId(standard)}`

/**
 * Runs teams one at a time. A team is set up once per `setting` object, by identity: never change a
 * setting once used (its teams would stay as they were), make a new one, which sets them up again.
 * The TC builds found start the short runs of every setting. Never throws for a team that cannot be
 * calculated. The caller releases the workers
 */
export function createTeamRunner({
  run,
  compare = compareTeamKqm,
  isCancelled,
  isOpen,
  clock,
}: {
  run: typeof optimizeTeamKqm
  /** What makes `pick`'s runs */
  compare?: typeof compareTeamKqm
  isCancelled: () => boolean
  /** Whether it is the open team */
  isOpen: (candidate: Pick<Candidate, 'members'>) => boolean
  /** Times the runs that tell how long the next ones take */
  clock?: { run(stage: Stage): () => void }
}) {
  const prepared = new WeakMap<SearchSetting, Map<Candidate, CandidateTeam>>()
  const teamsOf = (setting: SearchSetting) => {
    let teams = prepared.get(setting)
    if (!teams) prepared.set(setting, (teams = new Map()))
    return teams
  }
  const cache = new Map<string, KqmBuild>()
  const cacheKeyOf = (
    { standard }: SearchSetting,
    team: CandidateTeam,
    k: CharacterKey
  ) => tcCacheKey(k, standard, team.teamOpt.kqm?.constellations?.[k] ?? 0)
  /** The builds found for its TC members, but those with a weapon this team does not allow them */
  const knownBuilds = (setting: SearchSetting, team: CandidateTeam) =>
    Object.fromEntries(
      team.tc.flatMap((k) => {
        const build = cache.get(cacheKeyOf(setting, team, k))
        const allowed =
          build &&
          kqmWeapons(k, team.teamOpt.kqm).some(
            (w) =>
              w.key === build.weapon.key &&
              w.refinement === build.weapon.refinement
          )
        return allowed ? [[k, build]] : []
      })
    ) as KqmResult['builds']

  /** One run of a team, set up already or (`skipped`, or none kept) anew */
  const runOnce = async (
    setting: SearchSetting,
    candidate: Candidate,
    stage: Stage,
    skipped?: SkippedBursts,
    from?: CandidateTeam
  ): Promise<RunOutcome> => {
    const { work, gender, standard, mode, weapons } = setting
    let player: ReturnType<CandidateTeam['player']> | undefined
    try {
      const teams = teamsOf(setting)
      let team = skipped ? undefined : teams.get(candidate)
      if (!team) {
        const { members, rotation } = candidate
        const made = await prepareTeam(
          setting,
          members,
          rotation,
          false,
          isCancelled,
          skipped,
          from
        )
        if (typeof made === 'string') return { kind: 'dropped', why: made }
        teams.set(candidate, (team = made))
      }
      if (isCancelled()) return { kind: 'cancelled' }
      player = team.player(stage)
      const result = await run({
        builders: kqmBuildWorkers,
        database: work,
        teamId: team.teamId,
        gender,
        teamOpt: team.teamOpt,
        own: team.own,
        replay: player.replay,
        isCancelled,
        // (a full run is never started from builds: it would skip its rankings)
        ...(stage === 'full'
          ? FULL_RUN
          : { ...ESTIMATE_RUN, from: knownBuilds(setting, team) }),
      })
      const row =
        result &&
        rowOf(work, team, gender, standard, result, {
          members: candidate.members,
          rotation: candidate.rotation,
          // (real builds are only scored, as Team optimize does: that is their full run)
          stage: team.tc.length ? stage : 'full',
          current: isOpen(candidate),
          ...(mode && { mode }),
          ...(weapons && { weapons }),
        })
      return row
        ? { kind: 'row', row, team }
        : { kind: 'dropped', why: 'failed' }
    } catch (e) {
      if (e instanceof TeamOptCancelled || isCancelled())
        return { kind: 'cancelled' }
      console.error(e)
      return { kind: 'dropped', why: 'failed' }
    } finally {
      player?.close()
    }
  }

  return {
    /**
     * One run of a team; with `skipUncharged`, run again without the Bursts its members have no
     * Energy for, until everyone has it for those left (a run each, one member at a time)
     */
    async calculate(
      setting: SearchSetting,
      candidate: Candidate,
      stage: Stage
    ): Promise<RunOutcome> {
      const taken = clock?.run(stage)
      let made = await runOnce(setting, candidate, stage)
      let rounds = 0
      while (made.kind === 'row') {
        const { row, team } = made
        // (a run again starts from these)
        for (const k of team.tc) {
          const build = row.result.builds[k]
          if (build) cache.set(cacheKeyOf(setting, team, k), build)
        }
        if (!setting.skipUncharged) break
        const members = teamOptMembers(setting.work, team.teamId).map(
          (m) => m.characterKey
        )
        row.uncharged = unchargedOf(
          members,
          team.teamOpt,
          row.result,
          row.erShort
        )
        const skipped = moreSkipped(
          members,
          team.teamOpt,
          row.result,
          row.erShort,
          team.skipped
        )
        // (each time a member bursts less: what asks for the same again, or more often than a
        // member can be asked, would never end)
        if (
          !skipped ||
          sameSkipped(skipped, team.skipped) ||
          ++rounds > candidate.members.length * RAREST_BURST
        )
          break
        const again = await runOnce(setting, candidate, stage, skipped, team)
        if (again.kind === 'cancelled') return again
        // (it cannot be made so: as it was, marked short)
        if (again.kind === 'dropped') {
          teamsOf(setting).set(candidate, team)
          break
        }
        made = again
      }
      if (made.kind !== 'row') return made
      const { team } = made
      // (building of the free pieces takes most of a run)
      if (stage === 'full' || team.tc.length || isBuilt(team)) taken?.()
      return made
    },

    /**
     * A full run's team with other sets on a TC member, its weapon and the others' kept: main stats
     * and rolls chosen again, the rotation played again, its row as the run's own. Right after that
     * run it takes the engine 0.2 to 5 s, which still holds the run's work. The builds the next short
     * runs start from stay the run's
     */
    async pick(
      { work, gender, standard }: SearchSetting,
      { row: { result, ...row }, team }: Pick<MadeRow, 'row' | 'team'>,
      characterKey: CharacterKey,
      sets: KqmBuild['sets']
    ): Promise<RunOutcome> {
      if (isCancelled()) return { kind: 'cancelled' }
      let player: ReturnType<CandidateTeam['player']> | undefined
      try {
        player = team.player('full')
        const compared = await compare({
          builders: kqmBuildWorkers,
          database: work,
          teamId: team.teamId,
          gender,
          teamOpt: team.teamOpt,
          own: team.own,
          replay: player.replay,
          isCancelled,
          result,
          characterKey,
          weapon: result.builds[characterKey]!.weapon,
          sets,
          skipRankings: true,
          keepWorkers: true,
        })
        const picked =
          compared && rowOf(work, team, gender, standard, compared, row)
        return picked
          ? { kind: 'row', row: picked, team }
          : { kind: 'dropped', why: 'failed' }
      } catch (e) {
        if (e instanceof TeamOptCancelled || isCancelled())
          return { kind: 'cancelled' }
        console.error(e)
        return { kind: 'dropped', why: 'failed' }
      } finally {
        player?.close()
      }
    },
  }
}
