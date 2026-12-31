import type { GameMode } from '@genshin-optimizer/engine/energy'
import { GAME_MODES } from '@genshin-optimizer/engine/energy'
import type {
  StygianDifficultyKey,
  StygianPhaseKey,
} from '@genshin-optimizer/engine/fight'
import {
  stygianBosses,
  stygianDifficulties,
  stygianEnemy,
  stygianPresetKey,
} from '@genshin-optimizer/engine/fight'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { Team, TeamFightSettings } from '@genshin-optimizer/gi/db'
import {
  blastShieldKeys,
  isInnateAura,
  MAX_ENEMY_HP,
  validateFightSettings,
} from '@genshin-optimizer/gi/db'
import { isObject } from './format'
import type { TeamLinkProblem, TeamLinkTeam } from './types'

type Fields = Record<string, unknown>

/** How a team's fields are read, and told of what is wrong with them */
interface Reading {
  problem: (problem: Omit<TeamLinkProblem, 'team'>) => void
  num: (
    value: unknown,
    at: string,
    min: number,
    max: number,
    fallback: number,
    integer?: boolean
  ) => number
  bool: (value: unknown, at: string) => boolean | undefined
  unused: (object: Fields, known: readonly string[], at: string) => void
}

const LUCKS = ['average', 'safe', 'worst'] as const
const STARTS = ['full', 'empty'] as const

/** One of a field's choices: another value is told, and the default used */
function choice<Choice extends string>(
  value: unknown,
  at: string,
  choices: readonly Choice[],
  fallback: Choice,
  { problem }: Reading
): Choice {
  if (value === undefined) return fallback
  if ((choices as readonly unknown[]).includes(value)) return value as Choice
  problem({
    level: 'warning',
    code: 'choice',
    at,
    value: String(value),
    used: fallback,
  })
  return fallback
}

/** A Stygian Onslaught boss at its difficulty, as the enemy panel sets one */
function readBoss(
  enemy: Fields,
  at: string,
  reading: Reading
): Pick<Team, 'enemyOverride' | 'enemyPreset'> | undefined {
  const id = enemy['stygianBoss']
  if (id === undefined) return undefined
  const boss = stygianBosses.find((known) => known.id === id)
  if (!boss) {
    reading.problem({
      level: 'warning',
      code: 'choice',
      at: `${at}.stygianBoss`,
      value: String(id),
      used: '-',
    })
    return undefined
  }
  const phase = choice<StygianPhaseKey>(
    enemy['phase'],
    `${at}.phase`,
    boss.phases.map(({ key }) => key),
    boss.main,
    reading
  )
  const difficulty = choice<StygianDifficultyKey>(
    enemy['difficulty'],
    `${at}.difficulty`,
    stygianDifficulties.map(({ key }) => key),
    'dire',
    reading
  )
  const { level } = stygianDifficulties.find(({ key }) => key === difficulty)!
  return {
    enemyOverride: stygianEnemy(boss.id, phase, level),
    enemyPreset: stygianPresetKey(boss.id, phase),
  }
}

function readEnemy(
  enemy: Fields,
  at: string,
  reading: Reading
): NonNullable<TeamLinkTeam['enemy']> {
  const { num, bool, problem, unused } = reading
  unused(
    enemy,
    [
      'level',
      'resistance',
      'resistances',
      'defenseReduction',
      'defenseIgnore',
      'hp',
      'freezeImmune',
      'innateAura',
      'stygianBoss',
      'difficulty',
      'phase',
    ],
    at
  )
  const resistance = (value: unknown, field: string, fallback: number) =>
    num(value, `${at}.${field}`, -200, 200, fallback, false)
  const all = resistance(enemy['resistance'], 'resistance', 10)
  const each = isObject(enemy['resistances']) ? enemy['resistances'] : {}
  unused(each, allElementWithPhyKeys, `${at}.resistances`)
  const defense = (field: string) =>
    num(enemy[field], `${at}.${field}`, 0, 100, 0, false)
  const enemyOverride: Team['enemyOverride'] = {
    enemyLevel: num(enemy['level'], `${at}.level`, 1, 200, 100),
    enemyDefRed_: defense('defenseReduction'),
    enemyDefIgn_: defense('defenseIgnore'),
  }
  for (const element of allElementWithPhyKeys)
    enemyOverride[`${element}_enemyRes_`] = resistance(
      each[element],
      `resistances.${element}`,
      all
    )
  const boss = readBoss(enemy, at, reading)
  const freezeImmune = bool(enemy['freezeImmune'], `${at}.freezeImmune`)
  const innate = enemy['innateAura']
  const innateAura = isInnateAura(innate) ? innate : undefined
  if (innate !== undefined && !innateAura)
    problem({
      level: 'warning',
      code: 'element',
      at: `${at}.innateAura`,
      value: String(innate),
    })
  const hp =
    enemy['hp'] === undefined
      ? 0
      : num(enemy['hp'], `${at}.hp`, 1, MAX_ENEMY_HP, 0)
  return {
    ...boss,
    enemyOverride: { ...enemyOverride, ...boss?.enemyOverride },
    ...(freezeImmune !== undefined && { freezeImmune }),
    ...(innateAura && { innateAura }),
    ...(hp > 0 && { enemyHp: hp }),
  }
}

/** Members' HP at the start (%), full for those not named */
function readStartingHp(
  value: unknown,
  at: string,
  members: readonly string[],
  { num, unused }: Reading
): TeamFightSettings['startHp'] {
  if (!isObject(value)) return undefined
  unused(value, members, at)
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, percent]) => {
      if (!members.includes(key)) return []
      const hp = num(percent, `${at}.${key}`, 1, 100, 100, false)
      return hp < 100 ? [[key, hp]] : []
    })
  )
}

function readSettings(
  fight: Fields,
  at: string,
  members: readonly string[],
  isBoss: boolean,
  reading: Reading
): Pick<TeamLinkTeam, 'energy'> & { fightSettings?: TeamFightSettings } {
  const { num, bool, unused } = reading
  unused(
    fight,
    [
      'mode',
      'enemyParticles',
      'clearTime',
      'particleLuck',
      'startingEnergy',
      'startingHp',
      'wardSeconds',
      'healSeconds',
      'summonDefeated',
      'blastShield',
      'hitsTaken',
    ],
    at
  )
  const usual: GameMode = isBoss ? 'stygian' : 'abyss'
  const mode = choice(fight['mode'], `${at}.mode`, GAME_MODES, usual, reading)
  const isStygian = mode === 'stygian'
  const isFull =
    choice(
      fight['startingEnergy'],
      `${at}.startingEnergy`,
      STARTS,
      isStygian ? 'empty' : 'full',
      reading
    ) === 'full'
  const given = (field: string) => fight[field] !== undefined
  const energy: NonNullable<TeamLinkTeam['energy']> = {
    ...(given('enemyParticles')
      ? {
          enemyParticles: num(
            fight['enemyParticles'],
            `${at}.enemyParticles`,
            0,
            1000,
            0,
            false
          ),
        }
      : isStygian && { enemyParticles: 0 }),
    ...(given('clearTime') && {
      clearTime: num(fight['clearTime'], `${at}.clearTime`, 1, 3600, 90, false),
    }),
    ...(given('particleLuck') && {
      rng: choice(
        fight['particleLuck'],
        `${at}.particleLuck`,
        LUCKS,
        'safe',
        reading
      ),
    }),
  }
  const seconds = (field: string, min: number, max: number) =>
    given(field)
      ? num(fight[field], `${at}.${field}`, min, max, min, false)
      : undefined
  const fightSettings = validateFightSettings({
    wardSeconds: seconds('wardSeconds', 1, 60),
    healSeconds: seconds('healSeconds', -1, 40),
    hitsTaken: seconds('hitsTaken', 0, 20),
    summonDefeated: bool(fight['summonDefeated'], `${at}.summonDefeated`),
    blastShield: given('blastShield')
      ? choice(
          fight['blastShield'],
          `${at}.blastShield`,
          blastShieldKeys,
          'none',
          reading
        )
      : undefined,
    // (left out where it is what the enemy's fight starts with anyway: a boss's empty, others full)
    fullEnergy: isFull === isBoss ? isFull : undefined,
    startHp: readStartingHp(
      fight['startingHp'],
      `${at}.startingHp`,
      members,
      reading
    ),
  })
  return {
    ...(Object.keys(energy).length && { energy }),
    ...(fightSettings && { fightSettings }),
  }
}

/** The enemy of a link's team, and how the fight against it goes */
export function readFight(
  raw: Fields,
  base: string,
  members: readonly string[],
  reading: Reading
): Pick<TeamLinkTeam, 'enemy' | 'energy'> {
  const given = isObject(raw['enemy']) ? raw['enemy'] : undefined
  const fight = isObject(raw['fight']) ? raw['fight'] : undefined
  if (!given && !fight) return {}
  const enemy = readEnemy(given ?? {}, `${base}.enemy`, reading)
  const { energy, fightSettings } = readSettings(
    fight ?? {},
    `${base}.fight`,
    members,
    !!enemy.enemyPreset,
    reading
  )
  return {
    enemy: { ...enemy, ...(fightSettings && { fightSettings }) },
    ...(energy && { energy }),
  }
}
