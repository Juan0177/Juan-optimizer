import {
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'

/** What a search started from, to tell when the tab no longer matches it */
export interface SearchFrom {
  seed: string
  opener: string
  /** The rotation's timing and frame settings, as JSON */
  settings: string
  /** The builds it played with (`searchBuildsKey`); empty: it found its own */
  builds: string
}

/**
 * A tab's last rotation search, kept while the page is open: its dialog shows it again when it
 * opens, and a search still finishing after the dialog closed writes into it
 */
export interface SearchMemory<V> {
  values: Partial<V>
  /** The open dialog's own state, kept in step with `values` */
  setters: { [K in keyof V]?: (next: () => V[K] | undefined) => void }
  from?: SearchFrom
  /** The last search started: it is told to stop here, and only it still writes */
  token?: { cancelled: boolean }
}

const memories = new Map<string, SearchMemory<object>>()

/** The memory of a team tab's searches (`key`: its tab and team) */
export function useSearchMemory<V extends object>(key: string) {
  return useMemo(() => {
    let memory = memories.get(key)
    if (!memory) {
      memory = { values: {}, setters: {} }
      memories.set(key, memory)
    }
    return memory as SearchMemory<V>
  }, [key])
}

/** `useState` kept in `memory` too: what it last held when the dialog opens again */
export function useRemembered<V extends object, K extends keyof V>(
  memory: SearchMemory<V>,
  field: K
) {
  const [value, setValue] = useState<V[K] | undefined>(
    () => memory.values[field]
  )
  useEffect(() => {
    const own = (next: () => V[K] | undefined) => setValue(next)
    memory.setters[field] = own
    // (anything written between the first render and now)
    setValue(() => memory.values[field])
    return () => {
      if (memory.setters[field] === own) delete memory.setters[field]
    }
  }, [memory, field])
  const set = useCallback(
    (next: SetStateAction<V[K] | undefined>) => {
      const value =
        typeof next === 'function'
          ? (next as (prev: V[K] | undefined) => V[K] | undefined)(
              memory.values[field]
            )
          : next
      memory.values[field] = value
      memory.setters[field]?.(() => value)
    },
    [memory, field]
  )
  return [value, set] as const
}

/** Forgets every tab's searches (tests) */
export function forgetSearches() {
  memories.clear()
}
