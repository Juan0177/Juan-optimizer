// juanlab: find the best teams, what the dialog and Stygian Onslaught's page remember in the browser
import type { StygianDifficultyKey } from '@genshin-optimizer/engine/fight'
import { stygianDifficulties } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allKqmStandardKeys,
  kqmCustomRollRange,
} from '@genshin-optimizer/gi/consts'
import type { ChosenConstellations, SourceMode } from './memberSource'
import { canLock } from './poolChoice'
import type { RollChoice } from './rollChoice'
import { addMain } from './stygian/mainsChoice'
import type { WeaponSettings } from './weaponSettings'
import { readWeaponSettings } from './weaponSettings'

/** The characters considered to begin with: the owned ones, every one, or none */
const bases = ['mine', 'all', 'none'] as const
export type PoolBase = (typeof bases)[number]

export interface BestTeamsPrefs {
  /** Not the characters themselves: those obtained later are in it too */
  base: PoolBase
  /** Turned on one by one */
  added: CharacterKey[]
  /** Turned off one by one */
  ignored: CharacterKey[]
  /** Always in the team */
  locked: CharacterKey[]
  /** Absent: the default for the main */
  roll?: RollChoice
  /** Those chosen, for characters without a real build; absent: their own */
  constellations?: ChosenConstellations
  /** Stygian Onslaught's on-field characters, in the player's order; absent: never chosen */
  mains?: CharacterKey[]
  /** Stygian Onslaught's; absent: the first */
  difficulty?: StygianDifficultyKey
  /** Absent: 'mixed' */
  mode?: BestTeamsMode
  /** In the mode 'mine': a build of the free pieces for the owned characters without one */
  fill?: boolean
  /** Stygian Onslaught's, for new TC builds; absent: KQM's defaults */
  weapons?: WeaponSettings
}

export const bestTeamsModes = ['mine', 'tc', 'mixed'] as const
export type BestTeamsMode = (typeof bestTeamsModes)[number]
/** What a search is told */
export const sourceModeOf = ({ mode, fill }: BestTeamsPrefs): SourceMode =>
  mode === 'mine' && fill ? 'fill' : (mode ?? 'mixed')

export const allConstellations = [0, 1, 2, 3, 4, 5, 6] as const

const KEY = 'juanlabBestTeams'

const characters = (value: unknown): CharacterKey[] =>
  Array.isArray(value) ? allCharacterKeys.filter((k) => value.includes(k)) : []

function rollChoiceOf(value: unknown): RollChoice | undefined {
  const { kind, key, rolls } = (value ?? {}) as Record<string, unknown>
  if (kind === 'main') return { kind }
  const standard = allKqmStandardKeys.find((k) => k === key)
  if (kind === 'standard' && standard) return { kind, key: standard }
  const { min, max } = kqmCustomRollRange
  if (
    kind === 'custom' &&
    typeof rolls === 'number' &&
    Number.isInteger(rolls) &&
    rolls >= min &&
    rolls <= max
  )
    return { kind, rolls }
  return undefined
}

function constellationsOf(value: unknown): ChosenConstellations {
  const saved = (value ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    allCharacterKeys.flatMap((k) => {
      const c = saved[k]
      return allConstellations.some((n) => n === c) ? [[k, c]] : []
    })
  )
}

/** None of those saved is there any more: as never chosen. One Traveler, six at most (`addMain`) */
function mainsOf(value: unknown): CharacterKey[] | undefined {
  if (!Array.isArray(value)) return undefined
  const there = value.flatMap(
    (saved) => allCharacterKeys.find((k) => k === saved) ?? []
  )
  return there.length || !value.length
    ? there.reduce<CharacterKey[]>((mains, k) => addMain(mains, k), [])
    : undefined
}

export function readPrefs(): BestTeamsPrefs {
  let saved: Record<string, unknown> = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    // (no storage, or not ours: the defaults)
  }
  const roll = rollChoiceOf(saved['roll'])
  const constellations = constellationsOf(saved['constellations'])
  const mains = mainsOf(saved['mains'])
  const difficulty = stygianDifficulties.find(
    ({ key }) => key === saved['difficulty']
  )?.key
  const mode = bestTeamsModes.find((m) => m === saved['mode'])
  const weapons = readWeaponSettings(saved['weapons'])
  const locked: CharacterKey[] = []
  for (const key of characters(saved['locked']))
    if (canLock({ locked }, key)) locked.push(key)
  return {
    base: bases.find((b) => b === saved['base']) ?? 'mine',
    added: characters(saved['added']),
    ignored: characters(saved['ignored']),
    locked,
    ...(roll && { roll }),
    ...(Object.keys(constellations).length && { constellations }),
    ...(mains && { mains }),
    ...(difficulty && { difficulty }),
    ...(mode && { mode }),
    ...(saved['fill'] === true && { fill: true }),
    ...(weapons && { weapons }),
  }
}

export function writePrefs(prefs: BestTeamsPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // (no storage: remembered until the dialog closes)
  }
}

/** The characters a saved row added to a database, each as it was then: its starting weapon's id */
export type AddedBySave = Partial<
  Record<CharacterKey, { weapon: string; constellation: number }>
>

/** Where `writeAddedBySave` keeps them */
export const ADDED_KEY = 'juanlabBestTeams.added'

/** By database slot */
function readAllAdded(): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(ADDED_KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    // (no storage, or not ours: nobody was added)
    return {}
  }
}

export function readAddedBySave(slot: number): AddedBySave {
  const saved = (readAllAdded()[slot] ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    allCharacterKeys.flatMap((k) => {
      const { weapon, constellation } = (saved[k] ?? {}) as Record<
        string,
        unknown
      >
      return typeof weapon === 'string' &&
        weapon &&
        typeof constellation === 'number'
        ? [[k, { weapon, constellation }]]
        : []
    })
  )
}

export function writeAddedBySave(slot: number, added: AddedBySave): void {
  try {
    localStorage.setItem(
      ADDED_KEY,
      JSON.stringify({ ...readAllAdded(), [slot]: added })
    )
  } catch {
    // (no storage: they count as owned)
  }
}
