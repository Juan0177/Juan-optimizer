import { onDemand } from '@genshin-optimizer/common/react-util'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamShareProblem } from '@genshin-optimizer/gi/ui'
import { TeamShareError } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import {
  Box,
  Button,
  CircularProgress,
  InputBase,
  Popover,
  Typography,
} from '@mui/material'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, tokens, type } from '../TeamOptimize/ui'

const loadMakeLink = onDemand(() => import('./makeLink.js'))

type LinkState =
  | { type: 'making' }
  | { type: 'ready'; url: string; isCopied: boolean }
  | { type: 'failed'; why: TeamShareProblem }

/**
 * Puts a text that is still being made on the clipboard. Safari allows it only while the click
 * lasts, so the clipboard gets the promise.
 */
async function copyLater(text: Promise<string>): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard.write)
      throw new Error('The text itself is needed')
    const blob = text.then((value) => new Blob([value], { type: 'text/plain' }))
    // (told here when it fails: the link's own state says why)
    blob.catch(() => undefined)
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
    return true
  } catch {
    return copyNow(await text)
  }
}
const copyNow = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** A team's short link: `share` makes and copies it, `ShareLinkPopover` tells how it went */
export function useShareLink(teamId: string, kqm: boolean) {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [anchor, setAnchor] = useState<HTMLElement>()
  const [state, setState] = useState<LinkState>({ type: 'making' })
  const latest = useRef(0)
  useEffect(() => {
    return () => {
      latest.current = -1
    }
  }, [])
  const make = async () => {
    const turn = ++latest.current
    const show = (next: LinkState) => {
      if (latest.current === turn) setState(next)
    }
    show({ type: 'making' })
    const link = loadMakeLink().then(({ makeTeamLink }) =>
      makeTeamLink(database, teamId, {
        kqm,
        kqmName: t('kqmSave.name', {
          defaultValue: 'KQM · {{team}}',
          team: database.teams.get(teamId)?.name ?? '',
        }),
        i18n,
        gender,
      })
    )
    try {
      const isCopied = await copyLater(link)
      show({ type: 'ready', url: await link, isCopied })
      countUse('team-share')
    } catch (error) {
      const why = error instanceof TeamShareError ? error.why : 'failed'
      if (why === 'failed') console.error(error)
      show({ type: 'failed', why })
    }
  }
  return {
    anchor,
    state,
    share: (at: HTMLElement | undefined) => {
      setAnchor(at)
      void make()
    },
    again: () => void make(),
    copyAgain: async (url: string) =>
      setState({ type: 'ready', url, isCopied: await copyNow(url) }),
    close: () => setAnchor(undefined),
  }
}

export function ShareLinkPopover({
  anchor,
  state,
  again,
  copyAgain,
  close,
}: ReturnType<typeof useShareLink>) {
  const { t } = useTranslation('page_team')
  const field = useRef<HTMLInputElement>(null)
  return (
    <Popover
      open={!!anchor}
      anchorEl={anchor}
      onClose={close}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{
        paper: {
          'aria-label': t('teamShare.button', 'Share link'),
          role: 'dialog',
          sx: { mt: 0.75, p: 2, width: 380, maxWidth: 'calc(100vw - 32px)' },
        },
      }}
    >
      <Box
        role="status"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 24 }}
      >
        {state.type === 'making' ? (
          <CircularProgress size={18} color="inherit" />
        ) : (
          state.type === 'ready' &&
          state.isCopied && (
            <CheckRoundedIcon fontSize="small" color="success" />
          )
        )}
        <Typography sx={{ ...type.body, fontWeight: 600 }}>
          {state.type === 'making'
            ? t('teamShare.making', 'Making the link…')
            : state.type === 'failed'
              ? state.why === 'busy'
                ? t(
                    'teamShare.busy',
                    'That was a lot of links in a short time. Try again in a minute.'
                  )
                : t(
                    'teamShare.failed',
                    'The link could not be made. Check your connection and try again.'
                  )
              : state.isCopied
                ? t('teamShare.copied', 'Link copied')
                : t('teamShare.ready', 'The link is ready')}
        </Typography>
      </Box>
      {state.type === 'ready' && (
        <Box sx={{ display: 'flex', gap: 1, mt: 1.25 }}>
          <InputBase
            readOnly
            inputRef={field}
            value={state.url}
            onFocus={() => field.current?.select()}
            inputProps={{ 'aria-label': t('teamShare.button', 'Share link') }}
            sx={{
              flexGrow: 1,
              minWidth: 0,
              px: 1.25,
              border: hairline,
              borderRadius: tokens.radius.control,
              bgcolor: tokens.panel,
              fontSize: 14,
            }}
          />
          <Button
            size="small"
            variant="contained"
            color="secondary"
            startIcon={<ContentCopyIcon />}
            onClick={() => void copyAgain(state.url)}
          >
            {t('teamShare.copy', 'Copy')}
          </Button>
        </Box>
      )}
      {state.type === 'failed' && (
        <Button
          size="small"
          variant="contained"
          color="secondary"
          onClick={again}
          sx={{ mt: 1.25 }}
        >
          {t('teamShare.again', 'Try again')}
        </Button>
      )}
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ mt: 1.25, lineHeight: 1.45 }}
      >
        {t(
          'teamShare.note',
          'Whoever has the link can open this team as it is now and change a copy of it. What you change later is not in it. A link nobody opens for a year is deleted.'
        )}
      </Typography>
    </Popover>
  )
}
