import { syncEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamEnemy,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'

export type GameMode = 'abyss' | 'stygian'

/** The ER calculator's enemy particles in the Spiral Abyss (its default) */
export const ABYSS_PARTICLES = 9

/** The game mode a tab's ER calculator counts: a Stygian boss drops no Energy particles */
export const calculatorGameMode = (
  calculator: TeamOptEnergyCalculator | undefined
): GameMode => (calculator?.enemyParticles === 0 ? 'stygian' : 'abyss')

/** The game mode as a picture of a run names it: the Spiral Abyss, the usual one, goes unsaid */
export const picturedGameMode = (
  t: TFunction,
  calculator: TeamOptEnergyCalculator | undefined
) =>
  calculatorGameMode(calculator) === 'stygian'
    ? t('page_team:enemy.gameModeStygian', 'Stygian Onslaught')
    : undefined

/**
 * Sets the tab's ER calculator (the KQM tab's own with `kqm`) to the game mode's enemy particles,
 * made from its defaults if it has none yet. Back in the Abyss a number set by hand stays.
 */
export function setGameMode(
  teamOpt: TeamOpt,
  kqm: boolean,
  keys: CharacterKey[],
  mode: GameMode
) {
  const host = kqm ? (teamOpt.kqm ??= { ...defaultTeamOptKqm }) : teamOpt
  const current =
    host.energyCalculator ??
    syncEnergyCalculator(
      keys,
      undefined,
      teamOpt.rotationTime ?? 20,
      teamOpt.onField ?? keys[0]
    )
  host.energyCalculator = {
    ...current,
    enemyParticles:
      mode === 'stygian' ? 0 : current.enemyParticles || ABYSS_PARTICLES,
  }
}

/** `setGameMode` of a saved team */
export const setTeamGameMode = (
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  mode: GameMode
) =>
  database.teams.set(teamId, (saved) => {
    const teamOpt = saved.teamOpt ?? initTeamOpt()
    const keys = saved.loadoutData.flatMap((datum) => {
      const key = datum && database.teamChars.get(datum.teamCharId)?.key
      return key ? [key] : []
    })
    setGameMode(teamOpt, kqm, keys, mode)
    saved.teamOpt = teamOpt
  })

/**
 * The enemy's starting Energy for the game mode: a Stygian fight starts empty (set here, the player
 * can change it after); back in the Abyss an empty start goes back to the enemy's default
 */
export function setGameModeEnergy(enemy: TeamEnemy, mode: GameMode) {
  if (mode === 'stygian') {
    enemy.fightSettings = { ...enemy.fightSettings, fullEnergy: false }
    return
  }
  if (enemy.fightSettings?.fullEnergy !== false) return
  const { fullEnergy: _, ...rest } = enemy.fightSettings
  if (Object.keys(rest).length) enemy.fightSettings = rest
  else delete enemy.fightSettings
}
