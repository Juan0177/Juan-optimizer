import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

interface Question {
  title: ReactNode
  /** What it does, when the title does not say it all */
  detail?: ReactNode
  /** The button that does it: "Delete 12 artifacts" */
  action: string
  /** It takes something away */
  danger?: boolean
}

let asked: (Question & { answer: (yes: boolean) => void }) | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Asks before a change too big for an Undo alone; true once the player says yes */
export function askConfirm(question: Question): Promise<boolean> {
  asked?.answer(false)
  return new Promise((resolve) => {
    const mine = {
      ...question,
      answer: (yes: boolean) => {
        if (asked === mine) asked = undefined
        emit()
        resolve(yes)
      },
    }
    asked = mine
    emit()
  })
}

/** Where `askConfirm` asks: once, at the app's root */
export function ConfirmHost() {
  const { t } = useTranslation('ui')
  const titleId = useId()
  const current = useSyncExternalStore(
    subscribe,
    () => asked,
    () => undefined
  )
  // (its text stays while it fades out)
  const [last, setLast] = useState(current)
  if (current && current !== last) setLast(current)
  if (!last) return null
  const answer = (yes: boolean) => current?.answer(yes)
  return (
    <Dialog
      open={!!current}
      onClose={() => answer(false)}
      aria-labelledby={titleId}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle id={titleId} sx={{ pb: last.detail ? 1 : 2 }}>
        {last.title}
      </DialogTitle>
      {last.detail && (
        <DialogContent>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
            {last.detail}
          </Typography>
        </DialogContent>
      )}
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={() => answer(false)}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button
          autoFocus
          variant="contained"
          color={last.danger ? 'error' : 'primary'}
          onClick={() => answer(true)}
        >
          {last.action}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
