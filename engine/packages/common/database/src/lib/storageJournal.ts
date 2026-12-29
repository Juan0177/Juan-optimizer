import type { DBCachedStorage, KVBatch } from './DBCachedStorage'

/** In localStorage: the changes a page had not confirmed saved when it closed (or was hidden) */
export const JOURNAL_KEY = 'go_storage_journal'

interface Journal extends KVBatch {
  tab: string
}

/** The journal that is there, if it can be read */
export function savedJournal(): Journal | undefined {
  try {
    const journal: Journal | null = JSON.parse(
      localStorage.getItem(JOURNAL_KEY) ?? 'null'
    )
    const isValid =
      Array.isArray(journal?.entries) &&
      journal.entries.every(
        (entry) =>
          Array.isArray(entry) &&
          typeof entry[0] === 'string' &&
          (typeof entry[1] === 'string' || entry[1] === null)
      )
    return isValid ? journal : undefined
  } catch {
    return undefined
  }
}

/**
 * Keeps `journal`, or none; what is there stays if it can't be written. Where it doesn't fit
 * (localStorage holds some 5 MB), its longest entries are left out: teams with many results.
 */
export function setJournal(journal: Journal | undefined) {
  try {
    if (!journal) return localStorage.removeItem(JOURNAL_KEY)
    for (let { entries } = journal; ; ) {
      try {
        localStorage.setItem(
          JOURNAL_KEY,
          JSON.stringify({ ...journal, entries })
        )
        return
      } catch (e) {
        const longest = entries.reduce(
          (most, [, value]) => Math.max(most, value?.length ?? 0),
          0
        )
        // (with `clear`, what is left out would be deleted)
        if (journal.clear || !longest) throw e
        entries = entries.filter(
          ([, value]) => (value?.length ?? 0) <= longest / 2
        )
      }
    }
  } catch (e) {
    console.error(e)
  }
}

/**
 * Keeps this tab's journal, while it is the last that saved: when the page closes or is hidden,
 * what is not confirmed saved goes to localStorage (written at once: a write to IndexedDB started
 * as the page closes is dropped); as saves are confirmed, it shrinks, and goes when everything is
 * saved
 */
export function keepJournal(
  storage: DBCachedStorage,
  tab: string,
  isLastToSave: () => boolean
) {
  let kept = false
  const update = () => {
    if (storage.stopped || !isLastToSave()) return
    const unsaved = storage.unsavedChanges()
    if (unsaved) setJournal({ tab, ...unsaved })
    else if (kept && savedJournal()?.tab === tab) setJournal(undefined)
    kept = !!unsaved
  }
  const leave = () => {
    void storage.flush()
    update()
  }
  window.addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave()
  })
  storage.follow(() => {
    if (kept) update()
  })
}

/** Takes out of the journal of a closed tab what `tab` saved since: it is newer */
export function outdateJournal(tab: string, { clear, entries }: KVBatch) {
  const journal = savedJournal()
  if (!journal || journal.tab === tab) return
  const saved = new Set(entries.map(([key]) => key))
  const left =
    clear || journal.clear
      ? []
      : journal.entries.filter(([key]) => !saved.has(key))
  setJournal(left.length ? { ...journal, entries: left } : undefined)
}
