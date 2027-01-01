import type { GameMode } from '@genshin-optimizer/engine/energy'
import {
  ABYSS_PARTICLES,
  calculatorGameMode,
  syncEnergyCalculator,
  withGameMode,
} from '@genshin-optimizer/engine/energy'
import {
  appliedStygianPreset,
  stygianDifficulties,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamEnemy,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'
import { setScopedEnemy } from './enemyScope'

export type { GameMode }
export { ABYSS_PARTICLES, calculatorGameMode }

/**
 * The game mode as a picture of a run names it, with what it changes (by its name alone it reads as
 * if one of its bosses was chosen): the Spiral Abyss, the usual one, goes unsaid
 */
export const picturedGameMode = (
  t: TFunction,
  calculator: TeamOptEnergyCalculator | undefined
) =>
  calculatorGameMode(calculator) === 'stygian'
    ? `${t('page_team:enemy.gameModeStygian', 'Stygian Onslaught')} (${t(
        'page_team:teamOpt.versions.enemyParticles',
        { defaultValue: 'Enemy particles {{count}}', count: 0 }
      )})`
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
  host.energyCalculator = withGameMode(
    host.energyCalculator ??
      syncEnergyCalculator(
        keys,
        undefined,
        teamOpt.rotationTime ?? 20,
        teamOpt.onField ?? keys[0]
      ),
    mode
  )
}

/** `setGameMode` of a saved team; a mode it was not in yet: its enemy at that mode's level too */
export function setTeamGameMode(
  database: ArtCharDatabase,
  teamId: string,
  kqm: boolean,
  mode: GameMode
) {
  const before = database.teams.get(teamId)?.teamOpt
  const was = calculatorGameMode((kqm ? before?.kqm : before)?.energyCalculator)
  database.teams.set(teamId, (saved) => {
    const teamOpt = saved.teamOpt ?? initTeamOpt()
    const keys = saved.loadoutData.flatMap((datum) => {
      const key = datum && database.teamChars.get(datum.teamCharId)?.key
      return key ? [key] : []
    })
    setGameMode(teamOpt, kqm, keys, mode)
    saved.teamOpt = teamOpt
  })
  if (mode !== was)
    setScopedEnemy(database, teamId, kqm ? 'kqm' : 'team', (enemy) =>
      setGameModeLevel(enemy, mode)
    )
}

const modeLevel = (mode: GameMode) =>
  mode === 'stygian'
    ? stygianDifficulties.find(({ key }) => key === 'dire')!.level
    : 100

/**
 * The enemy at the game mode's level. A Stygian boss keeps its difficulty's (it has no HP at
 * another level): the custom enemy kept behind it takes the mode's
 */
export function setGameModeLevel(enemy: TeamEnemy, mode: GameMode) {
  const custom = appliedStygianPreset(enemy)
    ? (enemy.customEnemy ??= { enemyOverride: {} })
    : enemy
  custom.enemyOverride.enemyLevel = modeLevel(mode)
}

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
