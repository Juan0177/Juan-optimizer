import { useEffect, useState } from 'react'
import { useDatabase } from './useDatabase'

/**
 * A team, as last saved. What reads it is drawn again in the lane it was saved in: a save in a
 * transition leaves the page free (an external store's would block it until all of it is drawn).
 */
export function useTeam(teamId: string) {
  const { teams } = useDatabase()
  const read = () => ({ teams, teamId, team: teams.get(teamId) })
  const [seen, setSeen] = useState(read)
  useEffect(() => {
    const look = () => {
      const team = teams.get(teamId)
      setSeen((last) =>
        last.teams === teams && last.teamId === teamId && last.team === team
          ? last
          : { teams, teamId, team }
      )
    }
    // (saved between the render and now)
    look()
    return teams.follow(teamId, look)
  }, [teams, teamId])
  return seen.teams === teams && seen.teamId === teamId
    ? seen.team
    : teams.get(teamId)
}
