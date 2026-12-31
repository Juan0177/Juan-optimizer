import type { BurstChoices } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { PlanBuilds } from './burstScenarioRun'

/** Builds found for a Burst plan, and what tells it from the tab's rotation, whichever that is now */
export interface BurstEntry {
  builds: PlanBuilds
  /** Every member's Burst in it: how often it is used, and what is played in its place */
  bursts: BurstChoices
  /** Another rotation that was compared, as it was written */
  other?: string
}

/** A team tab's Burst scenarios, kept while the page is open */
export interface BurstMemory {
  /** The settings its builds were found with (`burstSettingsKey`) */
  settings: string
  /** The builds found, by what is played with them (`BurstBoard.keyOf`), the newest last */
  built: ReadonlyMap<string, BurstEntry>
  /** What the player has members play in their Bursts' places */
  instead: Partial<Record<CharacterKey, string>>
  /** …and what plays best there for a rotation, where nothing is written or picked */
  settled?: { text: string; instead: Partial<Record<CharacterKey, string>> }
  /** Other rotations to compare */
  others: readonly string[]
}

export interface BurstStore {
  get: () => BurstMemory
  set: (change: Partial<BurstMemory>) => void
  /** Keeps builds found with `settings`; those found with others go */
  keep: (settings: string, key: string, entry: BurstEntry) => void
  /**
   * Before a comparison: lets go of builds that are of no use to it, and of the oldest but the
   * rotation's own. Never during one, which would find them again.
   */
  makeRoom: (ownKey: string, isUseless: (builds: PlanBuilds) => boolean) => void
  subscribe: (listener: () => void) => () => void
}

/** Plans whose builds are kept for the next comparison, at most: every way of four members, and more */
const MOST_KEPT = 300

const empty: BurstMemory = {
  settings: '',
  built: new Map(),
  instead: {},
  others: [],
}

/** A comparison's memory of its own */
export function newBurstStore(): BurstStore {
  let memory = empty
  const listeners = new Set<() => void>()
  const set: BurstStore['set'] = (change) => {
    memory = { ...memory, ...change }
    for (const listener of [...listeners]) listener()
  }
  return {
    get: () => memory,
    set,
    keep: (settings, key, entry) => {
      const built = new Map(
        memory.settings === settings ? memory.built : undefined
      )
      built.delete(key)
      built.set(key, entry)
      set({ settings, built })
    },
    makeRoom: (ownKey, isUseless) => {
      const built = new Map(memory.built)
      for (const [key, { builds }] of memory.built)
        if (isUseless(builds)) built.delete(key)
      for (const key of [...built.keys()]) {
        if (built.size <= MOST_KEPT) break
        if (key !== ownKey) built.delete(key)
      }
      if (built.size < memory.built.size) set({ built })
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const stores = new Map<string, BurstStore>()

/** The memory of a team tab's Burst scenarios */
export function burstStore(tab: 'kqm' | 'team', teamId: string): BurstStore {
  const key = `${tab}:${teamId}`
  let store = stores.get(key)
  if (!store) {
    store = newBurstStore()
    stores.set(key, store)
  }
  return store
}

/**
 * Using a rotation changes some of the settings its builds were found with (the buffs the rotation
 * times are switched on): the other builds found are still for the tab as it is now. Gives back
 * what puts that back.
 */
export function keepBursts(
  tab: 'kqm' | 'team',
  teamId: string,
  before: string,
  settings: string
): () => void {
  const store = burstStore(tab, teamId)
  if (store.get().settings !== before) return () => undefined
  store.set({ settings })
  return () => {
    if (store.get().settings === settings) store.set({ settings: before })
  }
}

/** Forgets every tab's Burst scenarios (tests) */
export function forgetBursts() {
  stores.clear()
}
