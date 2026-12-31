import { countUse } from '@genshin-optimizer/gi/usage'
import UndoRoundedIcon from '@mui/icons-material/UndoRounded'
import { Button, Portal } from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Toast } from './Toast'

/** How long a change can be undone from its toast (ms) */
export const UNDO_TOAST_MS = 8000

interface UndoNotice {
  id: number
  message: ReactNode
  detail?: ReactNode
  undo: () => void
}

let notice: UndoNotice | undefined
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

/**
 * A toast with Undo at the foot of the page, wherever it was asked for (one at a time). In a
 * transition it shows once what it changes does. What comes back closes it, for a change undone
 * elsewhere.
 */
export function showUndoToast(value: Omit<UndoNotice, 'id'>) {
  const id = nextId++
  notice = { ...value, id }
  emit()
  return () => close(id)
}

function undo(from: UndoNotice) {
  countUse('undo')
  from.undo()
  close(from.id)
}

function close(id: number) {
  if (notice?.id !== id) return
  notice = undefined
  emit()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * Where `showUndoToast` shows: once, at the app's root. It floats above any dialog (in a portal,
 * shown last), and Ctrl/⌘+Z undoes too, out of a text field: a dialog keeps the keyboard inside it.
 */
export function UndoToastHost() {
  const { t } = useTranslation('ui')
  const [current, setCurrent] = useState(notice)
  useEffect(() => {
    const look = () => setCurrent(notice)
    look()
    return subscribe(look)
  }, [])
  useEffect(() => {
    if (!current) return
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key?.toLowerCase() !== 'z' ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.altKey ||
        typing(e.target)
      )
        return
      e.preventDefault()
      undo(current)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current])
  if (!current) return null
  return (
    <Portal>
      <Toast
        // (a new element each time: one shown before a dialog opened stays hidden from screen readers)
        key={current.id}
        open
        id={current.id}
        duration={UNDO_TOAST_MS}
        onClose={() => close(current.id)}
        message={current.message}
        detail={current.detail}
        actions={
          <Button
            size="small"
            color="inherit"
            startIcon={<UndoRoundedIcon />}
            aria-keyshortcuts="Control+Z Meta+Z"
            onClick={() => undo(current)}
          >
            {t('undo', 'Undo')}
          </Button>
        }
      />
    </Portal>
  )
}
