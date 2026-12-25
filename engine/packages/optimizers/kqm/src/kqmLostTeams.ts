import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kqmSetsId, teamBuildsId } from './kqmArtifacts'
import type { KqmBuild } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/** The teams that a run turned down, which it does not take again */
export function createKqmLostTeams(builds: Team) {
  const gearId = (state: Team) =>
    teamBuildsId(
      state,
      ({ weapon, sets }) =>
        `${weapon.key}@${weapon.refinement}|${kqmSetsId(sets)}`
    )
  const teams = new Set<string>()
  const gear = new Set<string>()
  return {
    /** Worse than the team before it: a pass took it, or its own play told */
    loseTeam: (state: Team) => {
      teams.add(teamBuildsId(state))
    },
    /**
     * Two teams, each on its own play. A ranking judged on the winner's play would take the
     * loser's weapons and sets again; a member's may still be the best beside another teammate's.
     */
    loseGear: (lost: Team, kept: Team) => {
      const id = gearId(lost)
      if (id !== gearId(kept)) gear.add(id)
    },
    isLost: (ck: CharacterKey, build: KqmBuild, team?: Team) => {
      const next = { ...builds, ...team, [ck]: build }
      return teams.has(teamBuildsId(next)) || gear.has(gearId(next))
    },
  }
}

export type KqmLostTeams = ReturnType<typeof createKqmLostTeams>
