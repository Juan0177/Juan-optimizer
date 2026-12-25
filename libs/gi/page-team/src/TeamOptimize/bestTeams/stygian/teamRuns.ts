// juanlab: three teams for Stygian Onslaught, a team's runs: short ones against no boss, full ones against its own
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import type { BestTeamRow } from '../searchRows'
import type { Candidate, createTeamRunner } from '../teamRunner'
import type { PlayClass } from './season'
import { bossEnemy, canFreeze, neutralEnemy, playClasses } from './season'
import { timedTeam, unownedOf } from './sharing'
import type { rowSeconds } from './teamFight'
import type { TimedTeam } from './types'

/** The search is to stop: nothing of what was being made is kept */
export class SearchStopped extends Error {}

/** A run's row, with the owned members on a weapon the user does not own */
export interface Made {
  row: BestTeamRow
  unowned: CharacterKey[]
}

/** A full run against a boss, with the team as it was set up (`copiesOf`) */
export interface FullRun extends Made {
  team: CandidateTeam
  seconds: number | undefined
}

export interface Estimate {
  team: TimedTeam
  /** The run that tells of each boss; undefined: it gave nothing */
  made: (Made | undefined)[]
}

/** The team after a full run against a boss: this time for that boss only, the rest as this run has it */
export const withFullRun = (
  team: TimedTeam,
  boss: number,
  { row, seconds, unowned }: FullRun
): TimedTeam =>
  timedTeam(
    row,
    team.seconds.map((s, i) => (i === boss ? seconds : s)),
    team.full.map((f, i) => f || i === boss),
    unowned.length > 0
  )

/** The runs of a search. Each throws `SearchStopped` when cancelled */
export function createTeamRuns({
  runner,
  secondsOf,
  shared,
  standards,
  worn,
  bosses,
  difficulty,
  isCancelled,
  elapsed,
}: {
  runner: ReturnType<typeof createTeamRunner>
  secondsOf: typeof rowSeconds
  shared: Omit<SearchSetting, 'standard' | 'enemy' | 'taken'>
  /** What each main's teams are made with */
  standards: ReadonlyMap<CharacterKey, KqmStandard>
  /** Weapons (ids) an estimate deals to no one */
  worn: readonly string[]
  bosses: readonly StygianBoss[]
  difficulty: StygianDifficultyKey
  isCancelled: () => boolean
  /** The search's clock, seconds */
  elapsed: () => number
}) {
  const classes = playClasses(bosses)
  // (whether it can be frozen does not matter to a team that cannot freeze)
  const anyBoss = classes
    .slice(0, 1)
    .map((c) => ({ ...c, bosses: bosses.map((_, i) => i) }))
  const taken = new Set(worn)
  // (one per main and play class: a team is set up once for each)
  const neutral = new Map<string, SearchSetting>()
  const neutralSetting = (main: CharacterKey, { freezeImmune }: PlayClass) => {
    const key = `${main}|${freezeImmune}`
    let setting = neutral.get(key)
    if (!setting) {
      setting = {
        ...shared,
        standard: standards.get(main)!,
        enemy: neutralEnemy(difficulty, freezeImmune),
        taken,
      }
      neutral.set(key, setting)
    }
    return setting
  }
  const timing = { runs: 0, seconds: 0 }
  /** A run with its seconds against some bosses (indexes); undefined: it gave no figure, in time */
  const runOf = async (
    setting: SearchSetting,
    candidate: Candidate,
    stage: 'estimate' | 'full',
    against: readonly number[]
  ) => {
    const made = await runner.calculate(setting, candidate, stage)
    if (isCancelled()) throw new SearchStopped()
    // (cancelled with the search going on: given up, as it took too long)
    if (made.kind !== 'row') return undefined
    const { row, team } = made
    const from = elapsed()
    const seconds = await secondsOf({
      setting,
      team,
      row,
      bosses: against.map((i) => bosses[i]!),
      difficulty,
      isCancelled,
      // (a boss at a time: for the runs that are shown)
      ...(stage === 'full' && { hpBonuses: true }),
    })
    // (cancelled: its times are unknown only for that)
    if (isCancelled()) throw new SearchStopped()
    timing.runs++
    timing.seconds += elapsed() - from
    return { row, team, unowned: unownedOf(team, row), seconds }
  }

  return {
    /** Seconds it takes to time a run against its bosses, which the clock's own do not have */
    timing: () => (timing.runs ? timing.seconds / timing.runs : 0),

    /**
     * A short run against no boss for each play class the team needs, timed against the bosses of it.
     * Undefined: none gave a figure
     */
    async estimate(candidate: Candidate): Promise<Estimate | undefined> {
      const main = candidate.members[0]!
      const seconds: (number | undefined)[] = bosses.map(() => undefined)
      const made: Estimate['made'] = bosses.map(() => undefined)
      const runs: Made[] = []
      for (const c of canFreeze(candidate.members) ? classes : anyBoss) {
        const setting = neutralSetting(main, c)
        const run = await runOf(setting, candidate, 'estimate', c.bosses)
        if (!run) continue
        const { row, unowned } = run
        runs.push({ row, unowned })
        c.bosses.forEach((boss, i) => {
          seconds[boss] = run.seconds[i]
          made[boss] = runs.at(-1)
        })
      }
      if (!runs.length) return undefined
      const full = bosses.map(() => false)
      const unowned = runs.some((r) => r.unowned.length)
      return {
        team: {
          ...timedTeam(runs[0]!.row, seconds, full, unowned),
          erShort: runs.some((r) => r.row.erShort.length),
        },
        made,
      }
    },

    /** A full run against a boss, its TC builds without the weapons `taken`. Undefined: no figure */
    async full(
      candidate: Candidate,
      boss: number,
      taken: ReadonlySet<string>
    ): Promise<FullRun | undefined> {
      const setting: SearchSetting = {
        ...shared,
        standard: standards.get(candidate.members[0]!)!,
        enemy: bossEnemy(bosses[boss]!, difficulty),
        taken,
      }
      const run = await runOf(setting, candidate, 'full', [boss])
      return run && { ...run, seconds: run.seconds[0] }
    },
  }
}
