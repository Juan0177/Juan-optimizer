import type { Team } from '@genshin-optimizer/gi/db'
import { DRIFTING_SNOW_BOSS, driftingSnow } from './bosses/driftingSnow'
import { emperor } from './bosses/emperor'
import { immortalConstruct } from './bosses/immortalConstruct'
import { LION_BOSS, lion } from './bosses/lion'
import { LYSIS_BOSS, lysis } from './bosses/lysis'
import {
  MOONGECKO_BOSS,
  MOONGECKO_DISENTANGLED,
  moongecko,
} from './bosses/moongecko'
import { OVERSEER_BOSS, overseer } from './bosses/overseer'
import { primoGeovishap } from './bosses/primoGeovishap'
import { SCULPTOR_BOSS, sculptor } from './bosses/sculptor'
import { SHELLSPINNER_BOSS, shellspinner } from './bosses/shellspinner'
import { wavebinder } from './bosses/wavebinder'
import { WOLF_BOSS, wolf } from './bosses/wolf'
import { FIGHT_LIMIT, openingOf, plain } from './fightModel'
import type {
  FightEstimate,
  FightSegment,
  FightSettings,
  FightTeam,
} from './fightTypes'
import type {
  StygianBoss,
  StygianDifficultyKey,
  StygianPhaseKey,
} from './stygianBosses'
import {
  appliedStygianPreset,
  stygianEnemy,
  stygianPresetKey,
} from './stygianBosses'

const models: Partial<
  Record<
    number,
    (
      boss: StygianBoss,
      hp: number,
      team: FightTeam,
      settings?: FightSettings
    ) => FightEstimate
  >
> = {
  1013061: wavebinder,
  1006063: emperor,
  [MOONGECKO_BOSS]: moongecko,
  [OVERSEER_BOSS]: overseer,
  [SCULPTOR_BOSS]: sculptor,
  [DRIFTING_SNOW_BOSS]: driftingSnow,
  [LION_BOSS]: lion,
  [LYSIS_BOSS]: lysis,
  [SHELLSPINNER_BOSS]: shellspinner,
  [WOLF_BOSS]: wolf,
  1015061: primoGeovishap,
  1015062: immortalConstruct,
}

/** The fight at a difficulty: its mechanics where they are known, else HP ÷ DPS at `phase` */
export function stygianFight(
  boss: StygianBoss,
  difficulty: StygianDifficultyKey,
  team: FightTeam,
  phase: StygianPhaseKey = boss.main,
  settings?: FightSettings
): FightEstimate {
  const hp = boss.hp[difficulty]
  const model = models[boss.id]
  if (model) return model(boss, hp, team, settings)
  const estimate = plain(boss, hp, team, phase, settings)
  return { ...estimate, notes: [...estimate.notes, 'mechanics'] }
}

/** Whether a boss's fight has its mechanics modelled */
export const stygianFightModelled = (bossId: number) => !!models[bossId]

/**
 * A modelled boss set at another of its phases, at its main one instead: its fight goes through all
 * of them, so the team's DPS is at the RES most of its HP is taken at. Undefined: as it should be
 */
export function atMainPhase(
  enemy: Pick<Team, 'enemyOverride' | 'enemyPreset'>
): Required<Pick<Team, 'enemyOverride' | 'enemyPreset'>> | undefined {
  const preset = appliedStygianPreset(enemy)
  if (!preset || !stygianFightModelled(preset.boss.id)) return undefined
  const { id, main } = preset.boss
  if (preset.phase.key === main) return undefined
  return {
    enemyOverride: {
      ...enemy.enemyOverride,
      ...stygianEnemy(id, main, enemy.enemyOverride.enemyLevel ?? 100),
    },
    enemyPreset: stygianPresetKey(id, main),
  }
}

/** The team's DPS against the enemy as set: all its elements' */
export const teamDps = (team: FightTeam) =>
  Object.values(team.dps).reduce<number>((sum, v) => sum + (v ?? 0), 0)

/** An enemy set by hand: its HP ÷ the team's DPS (no mechanics) */
export function customFight(
  hp: number,
  team: FightTeam,
  settings: FightSettings = { fullEnergy: true }
): FightEstimate {
  const dps = teamDps(team)
  const open = openingOf(team, settings)
  const openDps = open ? teamDps({ ...team, dps: open.dps }) : 0
  const openFor = open?.seconds ?? 0
  const openDone = Math.min(openFor, openDps > 0 ? hp / openDps : openFor)
  const left = Math.max(0, hp - openDps * openDone)
  const seconds =
    left <= 1e-6 && open
      ? openDone
      : dps > 0
        ? openDone + left / dps
        : undefined
  const end = Math.min(seconds ?? FIGHT_LIMIT, FIGHT_LIMIT)
  const segments: FightSegment[] = []
  if (openDone > 0)
    segments.push({
      start: 0,
      end: Math.min(openDone, end),
      state: 'regular',
      hpStart: 1,
      hpEnd: Math.max(0, 1 - (openDps * Math.min(openDone, end)) / hp),
      dps: openDps,
    })
  if (end > openDone || !open)
    segments.push({
      start: openDone,
      end,
      state: 'regular',
      hpStart: left / hp,
      hpEnd: Math.max(0, (left - dps * (end - openDone)) / hp),
      dps,
    })
  return {
    seconds:
      seconds !== undefined && seconds <= FIGHT_LIMIT ? seconds : undefined,
    parts:
      seconds !== undefined
        ? [{ key: 'custom', dps: hp / seconds, seconds }]
        : [],
    timeline: {
      segments,
      events: [],
    },
    notes: open ? ['opening'] : [],
    modelled: false,
  }
}

/**
 * An enemy in a fight: its level, RES and DEF, the preset it is, its HP if set by hand, and how
 * the team plays its mechanics where the fight cannot tell
 */
export type FightEnemy = Pick<
  Team,
  'enemyOverride' | 'enemyPreset' | 'enemyHp' | 'fightSettings'
>

/** The enemy's HP: a Stygian boss's at its difficulty, else the one set by hand (none: unknown) */
export function enemyHpOf(enemy: FightEnemy): number | undefined {
  const preset = appliedStygianPreset(enemy)
  if (preset)
    return preset.difficulty ? preset.boss.hp[preset.difficulty] : undefined
  return enemy.enemyHp
}

/**
 * How long the team takes to defeat the enemy: a Stygian boss's fight (its mechanics where they
 * are known), else its HP (set by hand) ÷ the team's DPS; its HP unknown: undefined
 */
export function enemyFight(
  enemy: FightEnemy,
  team: FightTeam
): FightEstimate | undefined {
  const preset = appliedStygianPreset(enemy)
  if (preset)
    return preset.difficulty
      ? stygianFight(
          preset.boss,
          preset.difficulty,
          team,
          preset.phase.key,
          enemy.fightSettings
        )
      : undefined
  return enemy.enemyHp
    ? customFight(enemy.enemyHp, team, {
        fullEnergy: enemy.fightSettings?.fullEnergy !== false,
      })
    : undefined
}

/**
 * The share of the fight's damage time a state with buffs of its own takes (the Moongecko's
 * Disentangled), and those buffs averaged over it: what a Team optimize run adds while it ranks
 * builds (one calculation, not one per state), so a build does not cap its CRIT Rate without
 * Disentangled's. Out of reach and cocooned stretches are not damage time (the cocoon's damage
 * is a sliver, its −100% CRIT Rate left out).
 */
export function fightBuffShare(
  estimate: FightEstimate | undefined
):
  | { share: number; bonus: { critRate_: number; all_dmg_: number } }
  | undefined {
  const segments = estimate?.timeline?.segments
  if (!segments?.length) return undefined
  let damage = 0
  let freed = 0
  for (const { start, end, state, dps } of segments) {
    if (!((dps ?? 0) > 0) || state === 'cocooned' || state === 'enhancedCocoon')
      continue
    damage += end - start
    if (state === 'disentangled') freed += end - start
  }
  if (!(damage > 0) || !(freed > 0)) return undefined
  const share = freed / damage
  return {
    share,
    bonus: {
      critRate_: MOONGECKO_DISENTANGLED.critRate_ * share,
      all_dmg_: MOONGECKO_DISENTANGLED.all_dmg_ * share,
    },
  }
}
