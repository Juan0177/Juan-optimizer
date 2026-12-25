// juanlab: three teams for Stygian Onslaught, the teams tried: their times, their runs and the best three of them
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import type { KnownTeam } from './knownTeams'
import type { Scored } from './nextTeam'
import { dealCopies } from './settled'
import type { OwnedWeapon } from './sharing'
import type { Estimate, FullRun, Made } from './teamRuns'
import { withFullRun } from './teamRuns'
import { alternatives, bestTrio, knownSeconds } from './trio'
import type { TimedTeam, Trio, TrioRow } from './types'

interface Tried {
  known: KnownTeam
  team: TimedTeam
  /** The latest run that tells of each boss */
  made: (Made | undefined)[]
  /** The latest full run against each boss */
  fulls: (FullRun | undefined)[]
}

/** `worn`: the mains' real weapons (ids), dealt to no one */
export function createTriedTeams(
  bosses: readonly StygianBoss[],
  owned: readonly OwnedWeapon[],
  worn: readonly string[]
) {
  const tried = new Map<string, Tried>()
  const none = bosses.map(() => undefined)
  const teams = () => [...tried.values()].map((t) => t.team)
  /** Whether a run of it gave a figure */
  const hasRow = (id: string) => !!tried.get(id)?.made.some((m) => m)
  /** The full runs of a trio that go together */
  const deal = (trio: Trio) =>
    dealCopies(
      trio.teams.map((team, boss) => {
        const of = team && tried.get(team.id)
        return { row: of?.made[boss]?.row, run: of?.fulls[boss] }
      }),
      owned,
      worn
    )
  return {
    hasRow,
    teams,
    deal,
    has: (id: string) => tried.has(id),
    /** Those with a figure are fewer (`withRow`) */
    count: () => tried.size,
    withRow: () => [...tried.keys()].filter(hasRow).length,
    scored: (): Scored[] =>
      [...tried.values()].map(({ team, known: { score } }) => ({
        team,
        score,
      })),
    best: () => bestTrio(teams(), bosses.length),

    /** Undefined: no run gave a figure, so it has no known time */
    estimated(known: KnownTeam, found: Estimate | undefined) {
      const { id, main, characters } = known
      tried.set(id, {
        known,
        team: found?.team ?? {
          id,
          main,
          characters,
          gear: [],
          seconds: none,
          full: bosses.map(() => false),
          erShort: false,
          unowned: false,
        },
        made: found?.made ?? none,
        fulls: none,
      })
    },

    /** Undefined: the run gave no figure. Its estimate is then none to choose it by, for any boss */
    calculated(id: string, boss: number, full: FullRun | undefined) {
      const of = tried.get(id)!
      tried.set(
        id,
        full
          ? {
              ...of,
              team: withFullRun(of.team, boss, full),
              made: of.made.map((m, i) => (i === boss ? full : m)),
              fulls: of.fulls.map((f, i) => (i === boss ? full : f)),
            }
          : { ...of, team: { ...of.team, seconds: none } }
      )
    },

    /**
     * What a trio has for each boss (a run's row is always the same object); nothing at all as long
     * as no team has a figure. `others`: with the alternatives
     */
    rowsOf(trio: Trio | undefined, others = false): TrioRow[] {
      if (![...tried.keys()].some(hasRow)) return []
      const dealt = trio && deal(trio)
      const shown = (team: TimedTeam, boss: number) => ({
        team,
        row: tried.get(team.id)!.made[boss]!.row,
        seconds: knownSeconds(team, boss),
      })
      return bosses.map((boss, i): TrioRow => {
        const team = trio?.teams[i]
        return {
          boss,
          ...(team && shown(team, i)),
          settled: !!dealt?.settled[i],
          copies: dealt?.copies[i] ?? [],
          unowned: team ? tried.get(team.id)!.made[i]!.unowned : [],
          alternatives:
            trio && others
              ? alternatives(trio, i, teams()).map((t) => shown(t, i))
              : [],
        }
      })
    },
  }
}
