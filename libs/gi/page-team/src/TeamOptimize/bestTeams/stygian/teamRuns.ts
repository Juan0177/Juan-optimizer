// juanlab: three teams for Stygian Onslaught, a team's runs: short ones against no boss, full ones against its own
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import { memberNamesOf } from '../../memberNames'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import type { Stage } from '../searchClock'
import type { BestTeamRow } from '../searchRows'
import type { Candidate, createTeamRunner, RunOutcome } from '../teamRunner'
import { farShort } from '../uncharged'
import { fastestBuild, resMatters } from './fastestBuild'
import { firstRotationsOf } from './firstRotation'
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

/** A team as a full run against a boss has it: that time alone */
export const calculatedTeam = (
  bosses: number,
  boss: number,
  { row, seconds, unowned }: FullRun
): TimedTeam => {
  const each = Array.from({ length: bosses }, (_, i) => i === boss)
  return timedTeam(
    row,
    each.map((its) => (its ? seconds : undefined)),
    each,
    unowned.length > 0
  )
}

/** Seconds the choice of a full run's build takes, until a search has made one */
export const CHOICE_SECONDS = 6

const mean = (xs: readonly number[], none: number) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : none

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
  isEnd,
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
  /** Whether no more is to be begun */
  isEnd: () => boolean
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
  /** Seconds each run took to time, by its stage, and each choice of a build (`fastestBuild`) */
  const timings: Record<Stage, number[]> = { estimate: [], full: [] }
  const choices: number[] = []
  /** And each choice of a first rotation */
  const firsts: number[] = []
  const mayChoose = bosses.some(resMatters)
  /** What a run gave; undefined: no figure, or given up as it took too long */
  const madeBy = (made: RunOutcome) => {
    if (isCancelled()) throw new SearchStopped()
    if (made.kind !== 'row') return undefined
    const { row, team } = made
    return { row, team, unowned: unownedOf(team, row) }
  }
  /** `hpBonuses`: for a run that is shown, a boss at a time */
  const timesOf = async (
    setting: SearchSetting,
    { row, team }: Pick<FullRun, 'row' | 'team'>,
    against: readonly StygianBoss[],
    hpBonuses: boolean
  ) => {
    const seconds = await secondsOf({
      setting,
      team,
      row,
      bosses: against,
      difficulty,
      isCancelled,
      ...(hpBonuses && { hpBonuses }),
    })
    // (cancelled: its times are unknown only for that)
    if (isCancelled()) throw new SearchStopped()
    return seconds
  }

  return {
    /**
     * Seconds a full run takes after what the clock has of it: timing it and, if a boss of the search
     * asks for that, choosing its build (as if every one did).
     * Until one was made: an estimate's timing, and `CHOICE_SECONDS`
     */
    afterFull: () =>
      mean(timings.full.length ? timings.full : timings.estimate, 0) +
      (mayChoose ? mean(choices, CHOICE_SECONDS) : 0) +
      mean(firsts, 0),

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
        const run = madeBy(
          await runner.calculate(setting, candidate, 'estimate')
        )
        if (!run) continue
        const from = elapsed()
        const against = c.bosses.map((i) => bosses[i]!)
        const times = await timesOf(setting, run, against, false)
        timings.estimate.push(elapsed() - from)
        const { row, unowned } = run
        runs.push({ row, unowned })
        c.bosses.forEach((boss, i) => {
          seconds[boss] = times[i]
          made[boss] = runs.at(-1)
        })
      }
      if (!runs.length) return undefined
      const full = bosses.map(() => false)
      const unowned = runs.some((r) => r.unowned.length)
      return {
        team: {
          ...timedTeam(runs[0]!.row, seconds, full, unowned),
          erShort: runs.some((r) => farShort(r.row)),
        },
        made,
      }
    },

    /**
     * A full run against a boss, its TC builds without the weapons `taken`, with the fastest of the
     * sets it ranked where that can matter (`fastestBuild`). Undefined: no figure
     */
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
      const against = [bosses[boss]!]
      const run = madeBy(await runner.calculate(setting, candidate, 'full'))
      if (!run) return undefined
      const timed = async (made: Omit<FullRun, 'seconds'>) => {
        const [seconds] = await timesOf(setting, made, against, true)
        return { ...made, seconds }
      }
      const { team } = run
      const fastTime = async (row: BestTeamRow) =>
        (await timesOf(setting, { row, team }, against, false))[0]
      /** With the fastest of the first rotations it can play */
      const withFirst = async (made: FullRun): Promise<FullRun> => {
        const { row } = made
        const names = memberNamesOf(
          row.members.map((characterKey) => ({ characterKey })),
          shared.i18n,
          shared.gender
        )
        const { options, replaces } = firstRotationsOf(row.rotation, names)
        if (!options.length || made.seconds === undefined || isEnd())
          return made
        const from = elapsed()
        // (without the bonuses on the enemy's HP, all of them: a time each)
        let best = {
          row,
          // (one written with Bursts gives way to the same without)
          seconds: replaces ? undefined : await fastTime(row),
        }
        for (const rotation of options) {
          const other = { ...row, rotation }
          const seconds = await fastTime(other)
          if (
            seconds !== undefined &&
            seconds < (best.seconds ?? Number.POSITIVE_INFINITY)
          )
            best = { row: other, seconds }
        }
        const fastest =
          best.row === row ? made : await timed({ ...made, row: best.row })
        firsts.push(elapsed() - from)
        return fastest
      }
      let from = elapsed()
      const made = await timed(run)
      timings.full.push(elapsed() - from)
      if (!resMatters(against[0]!)) return withFirst(made)
      let isChoice = false
      from = elapsed()
      const chosen = await fastestBuild(made, {
        isEnd,
        time: (row) => {
          isChoice = true
          return fastTime(row)
        },
        confirm: async (characterKey, sets) => {
          const picked = madeBy(
            await runner.pick(setting, run, characterKey, sets)
          )
          return picked && timed(picked)
        },
      })
      // (one with no other set to look at says nothing of the others)
      if (isChoice) choices.push(elapsed() - from)
      return withFirst(chosen)
    },
  }
}
