import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { firstRotations } from '@genshin-optimizer/engine/sim'
import type {
  ArtCharDatabase,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import type { EnemyScope } from '../Enemy/enemyScope'
import { setScopedEnemy } from '../Enemy/enemyScope'
import {
  ABYSS_PARTICLES,
  calculatorGameMode,
  setTeamGameMode,
} from '../Enemy/gameMode'
import { withPlayerSkill } from './playerSkillPlay'
import { withOpenerCounted } from './RotationTiming'
import type { TeamChoices } from './searchChoices'

/* The settings of a search that are its team's: as a tab has them, and set there */

/** A tab's settings now */
export const chosenIn = ({
  calculator,
  zeroEnergy,
  timing,
}: {
  calculator?: TeamOptEnergyCalculator
  zeroEnergy: boolean
  timing: RotationTimingSettings
}): TeamChoices => ({
  mode: calculatorGameMode(calculator),
  isFull: !zeroEnergy,
  rotations: firstRotations(timing) ?? 0,
  skill: timing.playerSkill ?? 'pro',
})

/** Whether nobody typed in how many particles the enemies drop: that goes with one game mode */
export const isUsualFight = (calculator?: TeamOptEnergyCalculator) =>
  [undefined, ABYSS_PARTICLES].includes(calculator?.enemyParticles)

/** A tab's timing with what is taken over; `isCounted`: a first rotation written apart too */
export function withChoices(
  timing: RotationTimingSettings,
  { rotations, skill }: Partial<TeamChoices>,
  isCounted?: boolean
): RotationTimingSettings {
  if (rotations === undefined && skill === undefined) return timing
  const played = skill ? withPlayerSkill(timing, skill) : timing
  if (!rotations) return played
  const next = { ...played, rotations }
  return isCounted ? withOpenerCounted(next, true) : next
}

/** Sets a tab's game mode and its enemy's starting Energy */
export function setTeamFight(
  database: ArtCharDatabase,
  teamId: string,
  scope: EnemyScope,
  { mode, isFull }: Partial<TeamChoices>
) {
  if (mode) setTeamGameMode(database, teamId, scope === 'kqm', mode)
  if (isFull !== undefined)
    setScopedEnemy(database, teamId, scope, (enemy) => {
      enemy.fightSettings = { ...enemy.fightSettings, fullEnergy: isFull }
    })
}
