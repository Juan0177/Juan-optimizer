import type { GameMode } from '@genshin-optimizer/engine/energy'
import {
  ABYSS_PARTICLES,
  calculatorGameMode,
  defaultEnergyCalculator,
} from '@genshin-optimizer/engine/energy'
import { appliedStygianPreset } from '@genshin-optimizer/engine/fight'
import { parseTiming } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type {
  BuildTc,
  TeamEnemy,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import type { TeamLinkMemberJson, TeamLinkTeamJson } from './format'

const SUBSTAT_DIGITS = 2
const rounded = (value: number, digits: number) => Number(value.toFixed(digits))

/** A member and its build, as a team link tells them (`readTeamLink` reads them back) */
export function memberInBrief(
  character: CharacterKey,
  { character: levels, weapon, artifact, directStats }: BuildTc
): TeamLinkMemberJson {
  const { slots, substats, sets } = artifact
  // (the format has no empty slot: the least a piece can give)
  const pieces = Object.entries(slots).flatMap(
    ([slot, { rarity, level, isEmpty }]) =>
      isEmpty
        ? [[slot, { rarity: 3, level: 0 }] as const]
        : rarity !== 5 || level !== 20
          ? [[slot, { rarity, level }] as const]
          : []
  )
  return {
    character,
    ...(levels && {
      level: levels.level,
      ascension: levels.ascension,
      constellation: levels.constellation,
      talents: { ...levels.talent },
    }),
    weapon: { ...weapon },
    ...(!directStats && {
      artifacts: {
        sets: { ...sets } as Record<string, number>,
        mainStats: {
          sands: slots.sands.statKey,
          goblet: slots.goblet.statKey,
          circlet: slots.circlet.statKey,
        },
        substats: Object.fromEntries(
          Object.entries(substats.stats).flatMap(([key, value]) =>
            value ? [[key, rounded(value, SUBSTAT_DIGITS)]] : []
          )
        ),
        ...(pieces.length && {
          pieces: Object.fromEntries(pieces),
        }),
      },
    }),
  }
}

/** A written rotation, as a team link tells it */
export function rotationInBrief({
  text,
  opener,
  timing,
}: {
  text: string
  opener: string
  timing: string
}): TeamLinkTeamJson['rotation'] {
  if (!text.trim()) return undefined
  const { pingMs, swapFrames, rotations, countOpener, playerSkill } =
    parseTiming(timing)
  return {
    text,
    ...(opener.trim() && { opener }),
    ...(pingMs !== undefined
      ? { ping: pingMs }
      : swapFrames !== undefined && { swapFrames }),
    ...(rotations && { rotations }),
    ...(countOpener && { countOpener }),
    ...(playerSkill && { playerSkill }),
  }
}

/** The most the format takes: an element the enemy is immune to */
const MAX_RES = 200

/** The RES most elements meet, and those that differ from it */
function resistancesInBrief(enemy: TeamEnemy['enemyOverride']) {
  const each = allElementWithPhyKeys.map(
    (element) =>
      [element, Math.min(MAX_RES, enemy[`${element}_enemyRes_`] ?? 10)] as const
  )
  const met = (res: number) => each.filter(([, own]) => own === res).length
  const [resistance] = each
    .map(([, res]) => res)
    .sort((a, b) => met(b) - met(a))
  const others = each.filter(([, res]) => res !== resistance)
  return {
    resistance,
    ...(others.length && { resistances: Object.fromEntries(others) }),
  }
}

/** The enemy, as a team link tells it */
export function enemyInBrief(enemy: TeamEnemy): TeamLinkTeamJson['enemy'] {
  const { enemyOverride, enemyHp, freezeImmune, innateAura } = enemy
  const { enemyLevel, enemyDefRed_, enemyDefIgn_ } = enemyOverride
  const { boss, phase, difficulty } = appliedStygianPreset(enemy) ?? {}
  return {
    level: enemyLevel ?? 100,
    ...resistancesInBrief(enemyOverride),
    ...(enemyDefRed_ && { defenseReduction: enemyDefRed_ }),
    ...(enemyDefIgn_ && { defenseIgnore: enemyDefIgn_ }),
    ...(enemyHp && { hp: enemyHp }),
    ...(freezeImmune !== undefined && { freezeImmune }),
    ...(innateAura && { innateAura }),
    // (at another level than its difficulties' it is no boss's fight: only its RES)
    ...(boss &&
      difficulty && {
        stygianBoss: boss.id,
        difficulty,
        ...(phase!.key !== boss.main && { phase: phase!.key }),
      }),
  }
}

/** How the fight goes, as a team link tells it; undefined: as any other */
export function fightInBrief(
  enemy: TeamEnemy,
  calculator: TeamOptEnergyCalculator | undefined
): TeamLinkTeamJson['fight'] {
  const { fullEnergy, startHp, ...plays } = enemy.fightSettings ?? {}
  const isBoss = !!enemyInBrief(enemy)?.stygianBoss
  const mode = calculatorGameMode(calculator)
  const isFull = fullEnergy ?? !isBoss
  const { enemyParticles = ABYSS_PARTICLES, clearTime, rng } = calculator ?? {}
  const untouched = defaultEnergyCalculator([])
  const usual: GameMode = isBoss ? 'stygian' : 'abyss'
  const fight: TeamLinkTeamJson['fight'] = {
    ...(mode !== usual && { mode }),
    ...(mode === 'abyss' &&
      enemyParticles !== ABYSS_PARTICLES && { enemyParticles }),
    ...(clearTime !== undefined &&
      clearTime !== untouched.clearTime && { clearTime }),
    ...(rng && rng !== untouched.rng && { particleLuck: rng }),
    ...(isFull !== (mode === 'abyss') && {
      startingEnergy: isFull ? 'full' : 'empty',
    }),
    ...(startHp && { startingHp: startHp }),
    ...plays,
  }
  return Object.keys(fight).length ? fight : undefined
}
