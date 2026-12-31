import type {
  ArtifactSlotKey,
  ElementWithPhyKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allElementWithPhyKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import { GCSIM_SET, GCSIM_STAT } from './gcsimConfig'
import { GCSIM_SETS, GCSIM_WEAPONS } from './gcsimShortNames'

type StatKey = MainStatKey | SubstatKey
type Stats = Partial<Record<StatKey, number>>
type MainSlot = 'sands' | 'goblet' | 'circlet'

/** A member of a gcsim config: its own name as the config has it, stats as the game shows them (46.6) */
export interface GcsimMember {
  name: string
  level?: number
  maxLevel?: number
  constellation?: number
  talent?: { auto: number; skill: number; burst: number }
  weapon?: {
    name: string
    refinement: number
    level: number
    maxLevel: number
  }
  sets: Record<string, number>
  /** Absent: its stats are not those of five artifacts */
  mains?: Record<MainSlot, MainStatKey>
  /** The slots whose main stat is a 4★ piece's */
  fourStar: ArtifactSlotKey[]
  substats: Partial<Record<SubstatKey, number>>
  startHp?: number
  startsEmpty?: boolean
}

export interface GcsimEnemy {
  level?: number
  resistances: Partial<Record<ElementWithPhyKey, number>>
  hp?: number
  freezeImmune?: boolean
}

/** What a gcsim config says besides its actions */
export interface GcsimTeam {
  members: GcsimMember[]
  enemy?: GcsimEnemy
  /** How many enemies it has: one is simulated here */
  enemies: number
  swapFrames?: number
}

const KEY_OF = new Map(
  Object.entries(GCSIM_STAT).map(([key, name]) => [name, key as StatKey])
)
const SET_OF = new Map<string, string>([
  ...GCSIM_SETS,
  ...Object.entries(GCSIM_SET).map(([key, name]) => [name, key] as const),
])
/** What a weapon or set is called here, or its name in the config */
const keyOf = (names: ReadonlyMap<string, string>, name = '') =>
  names.get(name.toLowerCase()) ?? name
const isPercent = (key: string) => key.endsWith('_')

const FIELD = /([\w%]+)\s*=\s*("[^"]*"|\[[^\]]*\]|[^\s;]+)/g
const fieldsOf = (text: string) =>
  [...text.matchAll(FIELD)].map(
    ([, key = '', value = '']) => [key, value.replace(/^"|"$/g, '')] as const
  )
const numbers = (text = '') => text.split(/[/,]/).map(Number)
const product = (text: string) =>
  text.split('*').reduce((all, one) => all * Number(one), 1)

const SLOTS = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const
const PIECES = [
  { rarity: 5, level: 20 },
  { rarity: 4, level: 16 },
] as const

interface Main {
  slot: ArtifactSlotKey
  key: MainStatKey
  value: number
  isFour: boolean
}

const mainsOf = (slot: ArtifactSlotKey): Main[] =>
  artSlotMainKeys[slot].flatMap((key) =>
    PIECES.map(({ rarity, level }) => ({
      slot,
      key,
      value: getMainStatValue(key, rarity, level) * (isPercent(key) ? 100 : 1),
      isFour: rarity === 4,
    }))
  )

/** How far a config rounds a main stat, in what the game shows */
const slack = (key: string) => (isPercent(key) ? 0.11 : 1.1)

/** What is left of `stats` without a main stat; undefined: it is not in them */
function without(stats: Stats, { key, value }: Main): Stats | undefined {
  const left = (stats[key] ?? 0) - value
  if (left < -slack(key)) return undefined
  const { [key]: _, ...others } = stats
  return left > slack(key) ? { ...others, [key]: left } : others
}

/** The five main stats that are in `stats`, by who fits (`isRest`: what may be left beside them) */
function fiveMains(
  stats: Stats,
  isRest: (rest: Stats) => boolean
): { mains: Main[]; rest: Stats } | undefined {
  const find = (at: number, rest: Stats): Main[] | undefined => {
    const slot = SLOTS[at]
    if (!slot) return isRest(rest) ? [] : undefined
    for (const main of mainsOf(slot)) {
      const left = without(rest, main)
      const others = left && find(at + 1, left)
      if (others) return [main, ...others]
    }
    return undefined
  }
  const mains = find(0, stats)
  if (!mains) return undefined
  return {
    mains,
    rest: mains.reduce((left, main) => without(left, main) ?? left, stats),
  }
}

const SUBSTATS: ReadonlySet<string> = new Set<SubstatKey>([
  'hp',
  'hp_',
  'atk',
  'atk_',
  'def',
  'def_',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
])
const areSubstats = (stats: Stats) =>
  Object.keys(stats).every((key) => SUBSTATS.has(key))

const summed = (lines: readonly Stats[]) => {
  const all: Stats = {}
  for (const line of lines)
    for (const [key, value] of Object.entries(line) as [StatKey, number][])
      all[key] = (all[key] ?? 0) + value
  return all
}

/** A member's main stats and substats: the line that is five main stats, else what fits all lines */
function artifactsOf(
  lines: readonly Stats[]
): Pick<GcsimMember, 'mains' | 'fourStar' | 'substats'> {
  const isNone = (rest: Stats) => !Object.keys(rest).length
  for (const [i, line] of lines.entries()) {
    const others = summed(lines.filter((_, j) => j !== i))
    const own = areSubstats(others) && fiveMains(line, isNone)
    if (own) return artifacts(own.mains, others)
  }
  const all = summed(lines)
  const found = fiveMains(all, areSubstats)
  return found
    ? artifacts(found.mains, found.rest)
    : { fourStar: [], substats: {} }
}

const artifacts = (mains: readonly Main[], substats: Stats) => ({
  mains: Object.fromEntries(
    mains.slice(2).map(({ slot, key }) => [slot, key])
  ) as Record<MainSlot, MainStatKey>,
  fourStar: mains.flatMap(({ slot, isFour }) => (isFour ? [slot] : [])),
  substats: substats as GcsimMember['substats'],
})

function characterOf(fields: ReturnType<typeof fieldsOf>) {
  const has = new Map(fields)
  const [level, maxLevel] = numbers(has.get('lvl') ?? has.get('level'))
  const [auto, skill, burst] = numbers(has.get('talent'))
  const start = new Map(
    (has.get('params') ?? '')
      .replace(/[[\]]/g, '')
      .split(',')
      .map((one) => one.split('=') as [string, string])
  )
  const startHp = Number(start.get('start_hp%'))
  return {
    ...(level && { level }),
    ...(maxLevel && { maxLevel }),
    ...(has.has('cons') && { constellation: Number(has.get('cons')) }),
    ...(auto && skill && burst && { talent: { auto, skill, burst } }),
    ...(startHp && { startHp }),
    ...(start.get('start_energy') === '0' && { startsEmpty: true }),
  }
}

function enemyOf(fields: ReturnType<typeof fieldsOf>): GcsimEnemy {
  const has = new Map(fields)
  const resist = has.get('resist')
  const hp = Number(has.get('hp'))
  return {
    ...(has.has('lvl') && { level: Number(has.get('lvl')) }),
    resistances: Object.fromEntries(
      allElementWithPhyKeys.flatMap((element) => {
        const own = has.get(element) ?? resist
        return own === undefined ? [] : [[element, Number(own) * 100]]
      })
    ),
    // (gcsim's configs give one that is not to be defeated about a billion)
    ...(hp > 0 && hp < 900_000_000 && { hp }),
    ...(Number(has.get('freeze_resist')) >= 1 && { freezeImmune: true }),
  }
}

/** The team, the enemy and the swap time of a gcsim config (`gcsimRotation` reads its actions) */
export function readGcsimTeam(config: string): GcsimTeam {
  const members = new Map<string, GcsimMember>()
  const lines = new Map<string, Stats[]>()
  const member = (name: string) => {
    const key = name.toLowerCase()
    let found = members.get(key)
    if (!found) {
      found = { name, sets: {}, fourStar: [], substats: {} }
      members.set(key, found)
      lines.set(key, [])
    }
    return found
  }
  const enemies: GcsimEnemy[] = []
  let swapFrames: number | undefined
  for (const statement of config
    .replace(/(#|\/\/).*$/gm, '')
    .split(/[;{}]/)
    .map((one) => one.trim())) {
    const [, name = '', verb, kind, rest = ''] =
      /^([\w]+)\s+(char|add)\b\s*(weapon|set|stats)?([\s\S]*)$/.exec(
        statement
      ) ?? []
    if (verb === 'char')
      Object.assign(member(name), characterOf(fieldsOf(rest)))
    else if (verb && kind === 'weapon') {
      const has = new Map(fieldsOf(`weapon${rest}`))
      const [level = 90, maxLevel = level] = numbers(has.get('lvl') ?? '90/90')
      member(name).weapon = {
        name: keyOf(GCSIM_WEAPONS, has.get('weapon')),
        refinement: Number(has.get('refine') ?? 1),
        level,
        maxLevel,
      }
    } else if (verb && kind === 'set') {
      const has = new Map(fieldsOf(`set${rest}`))
      member(name).sets[keyOf(SET_OF, has.get('set'))] = Number(
        has.get('count') ?? 4
      )
    } else if (verb && kind === 'stats') {
      member(name)
      lines.get(name.toLowerCase())!.push(
        summed(
          fieldsOf(rest).flatMap(([stat, value]) => {
            const key = KEY_OF.get(stat)
            const amount = product(value)
            return key && amount
              ? [{ [key]: isPercent(key) ? amount * 100 : amount }]
              : []
          })
        )
      )
    } else if (/^target\s/.test(statement))
      enemies.push(enemyOf(fieldsOf(statement)))
    else if (/^options\s/.test(statement)) {
      const delay = Number(new Map(fieldsOf(statement)).get('swap_delay'))
      if (delay) swapFrames = delay
    }
  }
  return {
    members: [...members].map(([key, one]) => ({
      ...one,
      ...artifactsOf(lines.get(key)!),
    })),
    ...(enemies[0] && { enemy: enemies[0] }),
    enemies: enemies.length,
    ...(swapFrames && { swapFrames }),
  }
}
