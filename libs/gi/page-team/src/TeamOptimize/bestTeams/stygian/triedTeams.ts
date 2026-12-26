// juanlab: three teams for Stygian Onslaught, the teams tried: their times, their runs and the best three of them
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { farShort } from '../uncharged'
import type { KnownTeam } from './knownTeams'
import type { Scored } from './nextTeam'
import { dealCopies } from './settled'
import type { OwnedWeapon } from './sharing'
import type { Estimate, FullRun, Made } from './teamRuns'
import { calculatedTeam } from './teamRuns'
import { alternatives, bestTrio, knownSeconds } from './trio'
import type { TimedTeam, Trio, TrioRow } from './types'

/** Where the times of a `TimedTeam` are from */
interface Source {
  /** The run that tells of each boss */
  made: readonly (Made | undefined)[]
  /** They are this full run's, against its boss */
  run?: FullRun
}

/** A team is one `TimedTeam` for its estimate and one for each boss it has a full run against */
interface Tried {
  known: KnownTeam
  hasRow: boolean
  /**
   * Without the times of the bosses a full run was tried against, and with the marks of the latest full
   * run: a weapon the other two teams hold is not there for the other bosses either
   */
  estimate: TimedTeam
  /** The latest full run's, by boss; undefined: none, or the latest gave no figure */
  calculated: (TimedTeam | undefined)[]
}

/** Every way to take one of each list */
const waysOf = <T>(lists: readonly (readonly T[])[]): T[][] =>
  lists.reduce<T[][]>(
    (ways, list) => ways.flatMap((way) => list.map((x) => [...way, x])),
    [[]]
  )

const marked = (trio: Trio, mark: 'erShort' | 'unowned') =>
  trio.teams.filter((team) => team?.[mark]).length
const sum = (trio: Trio) =>
  trio.teams.reduce((s, team, i) => s + (knownSeconds(team, i) ?? 0), 0)
/** `bestTrio`'s order, the best first */
const byOrder = (a: Trio, b: Trio) =>
  b.beaten - a.beaten ||
  b.covered - a.covered ||
  marked(a, 'erShort') - marked(b, 'erShort') ||
  marked(a, 'unowned') - marked(b, 'unowned') ||
  sum(a) - sum(b)

/** `worn`: the mains' real weapons (ids), dealt to no one */
export function createTriedTeams(
  bosses: readonly StygianBoss[],
  owned: readonly OwnedWeapon[],
  worn: readonly string[]
) {
  const tried = new Map<string, Tried>()
  const sources = new WeakMap<TimedTeam, Source>()
  const from = (team: TimedTeam, source: Source) => {
    sources.set(team, source)
    return team
  }
  /** The same with only these times */
  const only = (
    team: TimedTeam,
    keep: (boss: number) => boolean,
    { erShort, unowned } = team
  ) =>
    from(
      {
        ...team,
        erShort,
        unowned,
        seconds: team.seconds.map((s, i) => (keep(i) ? s : undefined)),
      },
      sources.get(team)!
    )
  /** Every full run made with its boss, those replaced by a later one of the same team too */
  const calculated: { team: TimedTeam; boss: number }[] = []

  const teams = () =>
    [...tried.values()].flatMap((t) => [
      t.estimate,
      ...t.calculated.flatMap((team) => team ?? []),
    ])
  const best = () => bestTrio(teams(), bosses.length)
  /** Whether a run of it gave a figure */
  const hasRow = (id: string) => !!tried.get(id)?.hasRow
  /** The full runs of a trio that go together */
  const deal = (trio: Trio) =>
    dealCopies(
      trio.teams.map((team, boss) => {
        const source = team && sources.get(team)
        return { row: source?.made[boss]?.row, run: source?.run }
      }),
      owned,
      worn
    )
  /** The bosses whose team is still to be calculated, or again without what the other two hold */
  const unsettled = (trio: Trio) => {
    const { settled } = deal(trio)
    return trio.teams.flatMap((team, i) => (team && !settled[i] ? [i] : []))
  }

  return {
    hasRow,
    teams,
    deal,
    best,
    unsettled,
    has: (id: string) => tried.has(id),
    /** Those with a figure are fewer (`withRow`) */
    count: () => tried.size,
    withRow: () => [...tried.keys()].filter(hasRow).length,
    scored: (): Scored[] =>
      [...tried.values()].flatMap(
        ({ estimate, calculated, known: { score } }) =>
          [estimate, ...calculated].flatMap((team) =>
            team ? [{ team, score }] : []
          )
      ),

    /** The best trio of full runs that go together, for at least so many bosses */
    bestSettled(covered: number): Trio | undefined {
      const each = bosses.map((_, boss) => [
        undefined,
        ...calculated.flatMap((c) => (c.boss === boss ? [c.team] : [])),
      ])
      return waysOf(each)
        .flatMap((way) => {
          const trio = bestTrio(
            way.flatMap((team) => team ?? []),
            bosses.length
          )
          return trio && trio.covered >= covered && !unsettled(trio).length
            ? [trio]
            : []
        })
        .sort(byOrder)[0]
    },

    /** The trio for at least so many bosses that the fewest full runs settle, the best of them */
    soonestSettled(covered: number): Trio | undefined {
      return waysOf(bosses.map(() => [false, true]))
        .flatMap((full) => {
          // (for some of the bosses, the teams calculated alone)
          const trio = bestTrio(
            teams().map((team) => only(team, (i) => !full[i] || team.full[i]!)),
            bosses.length
          )
          return trio && trio.covered >= covered
            ? [{ trio, runs: unsettled(trio).length }]
            : []
        })
        .sort((a, b) => a.runs - b.runs || byOrder(a.trio, b.trio))[0]?.trio
    },

    /** Undefined: no run gave a figure, so it has no known time */
    estimated(known: KnownTeam, found: Estimate | undefined) {
      const { id, main, characters } = known
      const none = bosses.map(() => undefined)
      const team = found?.team ?? {
        id,
        main,
        characters,
        gear: [],
        seconds: none,
        full: bosses.map(() => false),
        erShort: false,
        unowned: false,
      }
      tried.set(id, {
        known,
        hasRow: !!found,
        estimate: from(team, { made: found?.made ?? none }),
        calculated: none,
      })
    },

    /** Undefined: the run gave no figure. The team is then not to be chosen for that boss */
    calculated(id: string, boss: number, full: FullRun | undefined) {
      const of = tried.get(id)!
      const team =
        full &&
        from(calculatedTeam(bosses.length, boss, full), {
          made: bosses.map((_, i) => (i === boss ? full : undefined)),
          run: full,
        })
      if (team) calculated.push({ team, boss })
      tried.set(id, {
        ...of,
        estimate: only(of.estimate, (i) => i !== boss, team),
        calculated: of.calculated.map((c, i) => (i === boss ? team : c)),
      })
    },

    /**
     * What a trio has for each boss (a run's row is always the same object); nothing at all as long
     * as no team has a figure. `others`: with the alternatives
     */
    rowsOf(trio: Trio | undefined, others = false): TrioRow[] {
      if (![...tried.keys()].some(hasRow)) return []
      const dealt = trio && deal(trio)
      const madeOf = (team: TimedTeam, boss: number) =>
        sources.get(team)!.made[boss]!
      /** (with the marks of the run shown: an estimate is ranked by those of the latest full run) */
      const shown = (team: TimedTeam, boss: number) => {
        const { row, unowned } = madeOf(team, boss)
        return {
          team: {
            ...team,
            erShort: farShort(row),
            unowned: unowned.length > 0,
          },
          row,
          seconds: knownSeconds(team, boss),
        }
      }
      return bosses.map((boss, i): TrioRow => {
        const team = trio?.teams[i]
        return {
          boss,
          ...(team && shown(team, i)),
          settled: !!dealt?.settled[i],
          copies: dealt?.copies[i] ?? [],
          unowned: team ? madeOf(team, i).unowned : [],
          alternatives:
            trio && others
              ? alternatives(trio, i, teams()).map((t) => shown(t, i))
              : [],
        }
      })
    },
  }
}
