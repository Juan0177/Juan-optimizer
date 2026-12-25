// juanlab: the three teams of Stygian Onslaught, the season's bosses and the enemies teams are run against
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import {
  currentStygianSeason,
  nextStygianSeason,
  stygianBosses,
  stygianDifficulties,
  stygianEnemy,
  stygianFightModelled,
  stygianPresetKey,
  WOLF_BOSS,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamEnemy } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'

export type Season = NonNullable<ReturnType<typeof currentStygianSeason>>

/**
 * The season on at `date` (`YYYY-MM-DD`, default: today), else the next one (`upcoming`), with its
 * bosses in its order; none known: undefined
 */
export function seasonShown(
  date?: string
): { season: Season; bosses: StygianBoss[]; upcoming: boolean } | undefined {
  const current = currentStygianSeason(date)
  const season = current ?? nextStygianSeason(date)
  if (!season) return undefined
  return {
    season,
    bosses: season.bosses.flatMap(
      (id) => stygianBosses.find((b) => b.id === id) ?? []
    ),
    upcoming: !current,
  }
}

export const levelOf = (difficulty: StygianDifficultyKey): number =>
  stygianDifficulties.find((d) => d.key === difficulty)!.level

/** The boss as a team's enemy, in the phase its HP is mostly taken in */
export const bossEnemy = (
  boss: StygianBoss,
  difficulty: StygianDifficultyKey
): TeamEnemy => ({
  enemyOverride: stygianEnemy(boss.id, boss.main, levelOf(difficulty)),
  enemyPreset: stygianPresetKey(boss.id, boss.main),
})

/**
 * No boss: the difficulty's level, every RES the default 10%, no Energy at the start. A run against
 * it can be timed against every boss that agrees on `freezeImmune`
 */
export const neutralEnemy = (
  difficulty: StygianDifficultyKey,
  freezeImmune: boolean
): TeamEnemy => ({
  enemyOverride: { enemyLevel: levelOf(difficulty) },
  fightSettings: { fullEnergy: false },
  freezeImmune,
})

/** Bosses (indexes) a team plays the same against, as long as it can freeze */
export interface PlayClass {
  freezeImmune: boolean
  bosses: number[]
}

/** The bosses by whether they can be frozen, the class with most bosses first */
export const playClasses = (bosses: readonly StygianBoss[]): PlayClass[] =>
  [true, false]
    .map((freezeImmune) => ({
      freezeImmune,
      bosses: bosses.flatMap((b, i) =>
        b.freezeImmune === freezeImmune ? [i] : []
      ),
    }))
    .filter((c) => c.bosses.length)
    .sort((a, b) => b.bosses.length - a.bosses.length)

/** Whether a team can freeze: it has a Hydro and a Cryo member */
export function canFreeze(members: readonly CharacterKey[]): boolean {
  const elements = members.map(getCharEle)
  return elements.includes('hydro') && elements.includes('cryo')
}

/**
 * Whether only some teams can beat the boss (`canBeat`): the Glacial Wolf takes no damage until Pyro
 * or Electro Swirls break its spirit's ward
 */
export const asksForTeam = (bossId: number): boolean => bossId === WOLF_BOSS

/** Whether the team has the elements the boss cannot be beaten without */
export function canBeat(
  bossId: number,
  members: readonly CharacterKey[]
): boolean {
  if (!asksForTeam(bossId)) return true
  const elements = members.map(getCharEle)
  return (
    elements.includes('anemo') &&
    (elements.includes('pyro') || elements.includes('electro'))
  )
}

/** Whether a boss's time is only its HP ÷ the team's DPS: its mechanics are not simulated */
export const hpOverDps = (bossId: number): boolean =>
  !stygianFightModelled(bossId)
