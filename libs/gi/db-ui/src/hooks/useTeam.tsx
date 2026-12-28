import type { Team } from '@genshin-optimizer/gi/db'
import { useEffect, useRef, useState } from 'react'
import { useDatabase } from './useDatabase'

/**
 * A team, as last saved. What reads it is drawn again in the lane it was saved in: a save in a
 * transition leaves the page free (an external store's would block it until all of it is drawn).
 * `pick`: only a part of it, drawn again when that part changes (one that a save left as it was is
 * still the same object).
 */
export function useTeam(teamId: string): Team | undefined
export function useTeam<T>(
  teamId: string,
  pick: (team: Team | undefined) => T
): T
export function useTeam<T>(
  teamId: string,
  pick?: (team: Team | undefined) => T
) {
  const { teams } = useDatabase()
  const [seen, setSeen] = useState(() => ({
    teams,
    teamId,
    team: teams.get(teamId),
  }))
  const picked = useRef(pick)
  picked.current = pick
  // biome-ignore lint/correctness/useExhaustiveDependencies: `seen` is only where it starts from
  useEffect(() => {
    let last = seen.teams === teams && seen.teamId === teamId ? seen : undefined
    const look = () => {
      const team = teams.get(teamId)
      if (last?.team === team && last) return
      const { current } = picked
      // (never of a deleted team: `pick` may count on it, and what shows it is about to go)
      if (
        last?.team &&
        team &&
        current &&
        Object.is(current(last.team), current(team))
      ) {
        // (the same for this `pick`: kept for the next one)
        last.team = team
        return
      }
      last = { teams, teamId, team }
      setSeen(last)
    }
    // (saved between the render and now)
    look()
    return teams.follow(teamId, look)
  }, [teams, teamId])
  const team =
    seen.teams === teams && seen.teamId === teamId
      ? seen.team
      : teams.get(teamId)
  return pick ? pick(team) : team
}
