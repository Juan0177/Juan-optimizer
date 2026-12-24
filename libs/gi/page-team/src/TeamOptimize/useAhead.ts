import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useWhenCalm } from './livePick'

/** A change to a value: edits the draft in place, or returns a new one */
type Edit<T> = (draft: T) => T | void

const applied = <T>(edits: readonly Edit<T>[], draft: T) =>
  edits.reduce((value, edit) => edit(value) ?? value, draft)

/**
 * `saved` with the changes made here, shown at once. They are saved together (`save`, in the
 * background: the page is redrawn without blocking) once they pause, with `flush`, or when the
 * page goes; `onlyFlush`: not when they pause. `copy`: a draft of the value that the changes may
 * edit.
 */
export function useAhead<T>(
  saved: T,
  save: (update: Edit<T>) => void,
  copy: (value: T) => T,
  onlyFlush = false
) {
  const [edits, setEdits] = useState<readonly Edit<T>[]>([])
  const waiting = useRef<Edit<T>[]>([])
  const latestSave = useRef(save)
  latestSave.current = save
  const latestCopy = useRef(copy)
  latestCopy.current = copy
  const ahead = useMemo(
    () => (edits.length ? applied(edits, latestCopy.current(saved)) : saved),
    [saved, edits]
  )
  const saveNow = useCallback(() => {
    const now = waiting.current
    if (!now.length) return
    waiting.current = []
    // (saved and dropped here in one go: a change is never missing, nor made twice)
    startTransition(() => {
      latestSave.current((draft) => applied(now, draft))
      setEdits((all) => all.filter((edit) => !now.includes(edit)))
    })
  }, [])
  const { settle, cancel } = useWhenCalm(saveNow)
  const flush = useCallback(() => {
    cancel()
    saveNow()
  }, [cancel, saveNow])
  const gone = useRef(false)
  const change = useCallback(
    (edit: Edit<T>) => {
      waiting.current.push(edit)
      if (gone.current) return saveNow()
      setEdits((all) => [...all, edit])
      if (!onlyFlush) settle()
    },
    [saveNow, settle, onlyFlush]
  )
  useEffect(() => {
    gone.current = false
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
      gone.current = true
      flush()
    }
  }, [flush])
  return [ahead, change, flush] as const
}
