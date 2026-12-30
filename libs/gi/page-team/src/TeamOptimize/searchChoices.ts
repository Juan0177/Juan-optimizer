import type { PlayerSkill } from '@genshin-optimizer/engine/sim'
import { FIRST_ROTATIONS, PLAYER_SKILLS } from '@genshin-optimizer/engine/sim'
import { useSyncExternalStore } from 'react'
import type { GameMode } from '../Enemy/gameMode'

/* What rotation searches were last set to on this device: the next one, any team's, starts from it */

/** How long a search may take (s), from when it has builds to play with */
export const BUDGETS = [30, 120, 300, 900] as const

/** How long a rotation of a search may be (s); 0: any length */
export const LENGTHS = [20, 25, 30, 0] as const

/** The settings that are a team's: its DPS goes by them */
export interface TeamChoices {
  mode: GameMode
  /** The fight starts with full Energy */
  isFull: boolean
  /** How many rotations are counted from the start; 0: the steady pace */
  rotations: number
  skill: PlayerSkill
}

export interface SearchChoices extends TeamChoices {
  /** Counted from the start, a first rotation written apart is one of them */
  isCounted: boolean
  length: (typeof LENGTHS)[number]
  budget: (typeof BUDGETS)[number]
}

/** What a team has as long as nothing else is chosen for it */
const UNSET: TeamChoices = {
  mode: 'abyss',
  isFull: true,
  rotations: 0,
  skill: 'pro',
}

interface Kept {
  last: Partial<SearchChoices>
  /** What was chosen for a tab's rotation: it stays, though it is what one has anyway */
  own: Record<string, (keyof TeamChoices)[]>
}

const KEY = 'teamOpt.searchChoices'
/** Teams whose choices are kept at most, the latest */
const MOST_TEAMS = 500
const NONE: Kept = { last: {}, own: {} }

const isOneOf =
  (values: readonly unknown[]) =>
  (v: unknown): boolean =>
    values.includes(v)
const isBoolean = (v: unknown) => typeof v === 'boolean'
const isValid: Record<keyof SearchChoices, (v: unknown) => boolean> = {
  mode: isOneOf(['abyss', 'stygian']),
  isFull: isBoolean,
  rotations: isOneOf([0, ...FIRST_ROTATIONS]),
  skill: isOneOf(PLAYER_SKILLS),
  isCounted: isBoolean,
  length: isOneOf(LENGTHS),
  budget: isOneOf(BUDGETS),
}

function read(): Kept {
  try {
    const kept = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null')
    if (!kept || typeof kept !== 'object') return NONE
    const last = Object.fromEntries(
      Object.entries(kept.last ?? {}).filter(([k, v]) =>
        isValid[k as keyof SearchChoices]?.(v)
      )
    )
    const own = Object.fromEntries(
      Object.entries(kept.own ?? {}).filter(([, keys]) => Array.isArray(keys))
    ) as Kept['own']
    return { last, own }
  } catch {
    return NONE
  }
}

let kept: Kept | undefined
const listeners = new Set<() => void>()

const choices = () => {
  kept ??= read()
  return kept
}

function keep(next: Kept) {
  kept = next
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next))
  } catch {
    // (no storage: kept until the page closes)
  }
  for (const listener of [...listeners]) listener()
}

/** Forgets what is kept in memory: it is read again */
export function readChoicesAgain() {
  kept = undefined
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void) {
  if (!listeners.size) globalThis.window?.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size)
      globalThis.window?.removeEventListener('storage', onStorage)
  }
}

function onStorage({ key }: StorageEvent) {
  if (key === KEY || key === null) readChoicesAgain()
}

export const useSearchChoices = () =>
  useSyncExternalStore(subscribe, choices, choices)

/** The next search starts from these */
export const chooseForSearches = (next: Partial<SearchChoices>) =>
  keep({ ...choices(), last: { ...choices().last, ...next } })

/** A tab's rotation (its id) has these of its own from now on: no search changes them */
export function keepAsOwn(rid: string, keys: (keyof TeamChoices)[]) {
  const { last, own } = choices()
  const { [rid]: had = [], ...others } = own
  if (keys.every((k) => had.includes(k))) return
  const teams = Object.entries(others).slice(1 - MOST_TEAMS)
  keep({
    last,
    own: {
      ...Object.fromEntries(teams),
      [rid]: [...new Set([...had, ...keys])],
    },
  })
}

/**
 * What a search takes over from the last one: whatever was never chosen for its team (`now`). A game
 * mode only where its fight is the usual one
 */
export function takenOver(
  { last, own }: Kept,
  rid: string,
  now: TeamChoices,
  isUsual = true
): Partial<TeamChoices> {
  const isTaken = (key: keyof TeamChoices) =>
    (isUsual || key !== 'mode') &&
    now[key] === UNSET[key] &&
    last[key] !== undefined &&
    last[key] !== UNSET[key] &&
    !own[rid]?.includes(key)
  return Object.fromEntries(
    (Object.keys(UNSET) as (keyof TeamChoices)[])
      .filter(isTaken)
      .map((key) => [key, last[key]])
  )
}
