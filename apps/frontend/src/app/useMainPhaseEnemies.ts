import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useEffect } from 'react'

/**
 * Moves a team's boss (and its KQM tab's) to the boss's main phase where its whole fight is
 * modelled, no edit of the team
 */
async function keepMainPhase(database: ArtCharDatabase, teamId: string) {
  const saved = database.teams.get(teamId)
  if (!saved?.enemyPreset && !saved?.teamOpt?.kqm?.enemy?.enemyPreset) return
  // (loaded only for a team with a boss: the bosses are no part of the app's first load)
  const { atMainPhase } = await import('@genshin-optimizer/engine/fight')
  const team = database.teams.get(teamId)
  const enemy = team && atMainPhase(team)
  const own = team?.teamOpt?.kqm?.enemy
  const kqmEnemy = own && atMainPhase(own)
  if (!enemy && !kqmEnemy) return
  database.teams.initializeSettings(teamId, (team) => {
    Object.assign(team, enemy)
    if (team.teamOpt?.kqm?.enemy)
      Object.assign(team.teamOpt.kqm.enemy, kqmEnemy)
  })
}

/** Keeps every team of a database so: those saved, then those imported or received later */
export function keepMainPhases(database: ArtCharDatabase) {
  const keep = (teamId: string) =>
    keepMainPhase(database, teamId).catch((error: unknown) =>
      console.warn('Could not check the phase of a team’s boss', error)
    )
  for (const teamId of database.teams.keys) void keep(teamId)
  return database.teams.followAny((teamId, reason) => {
    if (reason !== 'remove') void keep(teamId)
  })
}

export function useMainPhaseEnemies(database: ArtCharDatabase) {
  useEffect(() => keepMainPhases(database), [database])
}
