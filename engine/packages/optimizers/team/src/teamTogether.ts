import { yieldBetweenSteps } from './pageTurns'
import { better } from './searchProblem'
import type { OptimizeTeamRequest } from './solve'
import { TeamOptCancelled } from './solveTypes'
import type { TeamChange } from './teamChanges'
import { createTeamChanges } from './teamChanges'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { bySlotOf, copyState } from './teamState'
import type { FoundTeam, Team, Weights } from './wholeTeam'
import { createWholeTeam, NONE } from './wholeTeam'

/** Times each kind of change is looked for, again from the better team it led to */
const LOOKS = 2
/** Other choices of sets whose pieces are changed too: so many, this close below the team at most */
const OTHERS = 5
const OTHERS_WITHIN = 0.03
/** Teams worth the rounds: so many, this close below the team at most (none further below ever won) */
const MAX_STARTS = 3
const STARTS_WITHIN = 0.005

/**
 * Teams found by choosing every member's artifacts at once, the weapons as they are: from the team
 * there is and from changes of its sets and main stats, each piece is tried on the whole team's
 * damage. A member's own step, or an exchange between two, does not lead there when it only pays
 * once the others change too. They are starts for the rounds, which prove each build, not results.
 */
export function createTogetherStarts(
  setup: TeamSetup,
  {
    isCancelled,
    teamOpt,
  }: {
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  /** The teams from `s` worth the rounds again, best first */
  return async (s: TeamState): Promise<TeamState[]> => {
    if (setup.order.length < 2) return []
    const whole = createWholeTeam(setup, s, teamOpt)
    if (!whole) return []
    const { climb, from, inRules, own, pieces, scoreOf, weigh } = whole
    if (from.some((build, m) => build.includes(NONE) || !inRules(m, build)))
      return []
    const { setsOf, setChanges, pairChanges, handOvers, pieceChanges } =
      createTeamChanges(whole)

    /** The best team of each choice of sets */
    const found = new Map<string, FoundTeam>()
    const keep = (team: FoundTeam) => {
      const sets = setsOf(team.team)
      const known = found.get(sets)
      if (!known || better(team, known)) found.set(sets, team)
      return team
    }
    /** The best team that `changesOf` one lead to, and theirs */
    const improve = async (
      from: FoundTeam,
      changesOf: (team: Team, weights: Weights) => readonly TeamChange[]
    ) => {
      let best = from
      for (let look = 0; look < LOOKS; look++) {
        const { team } = best
        const weights = weigh(team)
        for (const change of changesOf(team, weights)) {
          if (isCancelled()) throw new TeamOptCancelled()
          await yieldBetweenSteps()
          const next = keep(climb(change.team, weights, change.held))
          if (better(next, best)) best = next
        }
        if (best.team === team) break
      }
      return best
    }
    const now = scoreOf(from)
    const within = (share: number) =>
      [...found.values()]
        .filter(
          ({ miss, value }) =>
            miss <= now.miss && value >= now.value - Math.abs(now.value) * share
        )
        .sort((x, y) => (better(x, y) ? -1 : 1))

    let best = keep(climb(from))
    for (const changesOf of [setChanges, handOvers, pairChanges, pieceChanges])
      best = await improve(best, changesOf)
    const done = setsOf(best.team)
    for (const other of within(OTHERS_WITHIN)
      .filter(({ team }) => setsOf(team) !== done)
      .slice(0, OTHERS))
      await improve(other, pieceChanges)

    return within(STARTS_WITHIN)
      .filter((team) => setsOf(team.team) !== setsOf(from) || better(team, now))
      .slice(0, MAX_STARTS)
      .map(({ team }) => {
        const next = copyState(s)
        for (const [m, { characterKey }] of own.entries())
          next.builds[characterKey] = bySlotOf(
            (slot) => pieces[team[m][slot]].id
          )
        return next
      })
  }
}
