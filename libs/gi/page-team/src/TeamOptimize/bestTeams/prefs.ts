// juanlab: find the best teams, what the dialog remembers in the browser
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allKqmStandardKeys,
  kqmCustomRollRange,
} from '@genshin-optimizer/gi/consts'
import { canLock } from './poolChoice'
import type { RollChoice } from './rollChoice'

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
}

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

export function readPrefs(): BestTeamsPrefs {
  let saved: Record<string, unknown> = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    // (no storage, or not ours: the defaults)
  }
  const roll = rollChoiceOf(saved['roll'])
  const locked: CharacterKey[] = []
  for (const key of characters(saved['locked']))
    if (canLock({ locked }, key)) locked.push(key)
  return {
    base: bases.find((b) => b === saved['base']) ?? 'mine',
    added: characters(saved['added']),
    ignored: characters(saved['ignored']),
    locked,
    ...(roll && { roll }),
  }
}

export function writePrefs(prefs: BestTeamsPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // (no storage: remembered until the dialog closes)
  }
}
