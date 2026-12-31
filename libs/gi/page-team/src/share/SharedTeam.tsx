import {
  DatabaseContext,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import {
  TEAM_LINK_PARAM,
  TEAM_LINK_PATH,
} from '@genshin-optimizer/gi/team-link'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import LinkRoundedIcon from '@mui/icons-material/LinkRounded'
import PlaylistAddRoundedIcon from '@mui/icons-material/PlaylistAddRounded'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import { Box, Button, CircularProgress, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Navigate,
  Link as RouterLink,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { calculateOnOpen } from '../TeamOptimize/calculateOnOpen'
import { hairline, tokens, type } from '../TeamOptimize/ui'
import { addOwnTeam, takeBackTeam } from './addOwnTeam'
import { keepGuest, useGuest } from './guest'
import { ownTeamOf } from './makeLink'

/**
 * A team opened by its short link: the team's pages (`children`) on a copy of its own. It can be
 * changed, run and shared again like any other; the player's own teams stay as they are.
 */
export function SharedTeam({
  shareId,
  teamId,
  children,
}: {
  shareId: string
  /** The team on the page; absent: the link was just opened */
  teamId?: string
  children: ReactNode
}) {
  const { t, i18n } = useTranslation('page_team')
  const own = useDatabase()
  const { gender } = useDBMeta()
  const context = useContext(DatabaseContext)
  const navigate = useNavigate()
  const { pathname, state: arrival } = useLocation()
  const { state, startOver } = useGuest(own, shareId, {
    i18n,
    gender,
    buildName: t('teamLink.buildNameLink', 'From a team link'),
  })
  const database = state.status === 'ready' ? state.database : undefined
  const guestContext = useMemo(
    () =>
      database && {
        ...context,
        database,
        setDatabase: () => {
          throw new Error('A shared team keeps its own database')
        },
        own: context,
      },
    [context, database]
  )
  // (only once its own page is left: that page has nowhere to be without its team)
  const takeBack = (arrival as { takeBack?: string } | null)?.takeBack
  useEffect(() => {
    if (takeBack) takeBackTeam(own, takeBack)
  }, [own, takeBack])
  useEffect(() => {
    if (state.status !== 'ready') return
    const keep = () => keepGuest(shareId, state)
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', keep)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', keep)
    }
  }, [shareId, state])
  if (state.status === 'import')
    return (
      <Navigate
        to={`${TEAM_LINK_PATH}?${TEAM_LINK_PARAM}=${state.payload}`}
        replace
      />
    )
  if (state.status !== 'ready' || !guestContext)
    return (
      <Notice
        status={state.status === 'ready' ? 'loading' : state.status}
        again={startOver}
      />
    )
  if (!teamId || !state.database.teams.get(teamId))
    return (
      <Navigate
        to={
          teamId
            ? pathname.replace(teamId, state.teamId)
            : `/teams/${state.teamId}/${state.tab}`
        }
        replace
      />
    )
  return (
    <DatabaseContext.Provider value={guestContext}>
      <SharedBar
        onAdd={() => {
          const added = addOwnTeam(
            own,
            ownTeamOf(state.database, teamId, { withResults: true })
          )
          if (!added) return
          if (state.database.teamOptResults.getRun(teamId))
            calculateOnOpen(own, added)
          countUse('team-share-add')
          navigate(pathname.replace(teamId, added))
          showUndoToast({
            message: t('teamShare.added', 'Added to your teams'),
            undo: () => navigate(pathname, { state: { takeBack: added } }),
          })
        }}
        onStartOver={() =>
          showUndoToast({
            message: t(
              'teamShare.startedOver',
              'Back to the team as it was shared'
            ),
            undo: startOver(),
          })
        }
      />
      {children}
    </DatabaseContext.Provider>
  )
}

/** Above a shared team's pages: that it is a copy, and what can be done with it */
function SharedBar({
  onAdd,
  onStartOver,
}: {
  onAdd: () => void
  onStartOver: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      component="aside"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1,
        mt: { xs: 1, md: 2 },
        px: { xs: 1.5, sm: 2 },
        py: 1,
        border: hairline,
        borderRadius: tokens.radius.panel,
        bgcolor: tokens.raised,
      }}
    >
      <LinkRoundedIcon fontSize="small" sx={{ color: tokens.gold }} />
      <Typography
        sx={{ ...type.body, flex: '1 1 260px', minWidth: 0, py: 0.25 }}
      >
        <strong>{t('teamShare.shared', 'Shared team')}</strong>
        {' · '}
        {t(
          'teamShare.sharedNote',
          'Change and run anything here: it is a copy, and your own teams stay as they are.'
        )}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, ml: 'auto' }}>
        <Button
          size="small"
          color="inherit"
          startIcon={<ReplayRoundedIcon />}
          onClick={onStartOver}
        >
          {t('teamShare.startOver', 'Start over')}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="secondary"
          startIcon={<PlaylistAddRoundedIcon />}
          onClick={onAdd}
        >
          {t('teamShare.add', 'Add to my teams')}
        </Button>
      </Box>
    </Box>
  )
}

function Notice({
  status,
  again,
}: {
  status: 'loading' | 'gone' | 'failed'
  again: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        display: 'grid',
        justifyItems: 'center',
        gap: 2,
        py: { xs: 8, sm: 14 },
        textAlign: 'center',
      }}
    >
      {status === 'loading' ? (
        <CircularProgress color="inherit" />
      ) : (
        <ErrorOutlineRoundedIcon sx={{ color: 'text.secondary' }} />
      )}
      <Typography role="status" sx={{ ...type.body, maxWidth: 460 }}>
        {status === 'loading'
          ? t('teamShare.opening', 'Opening the team…')
          : status === 'gone'
            ? t(
                'teamShare.gone',
                'There is no team at this link. It may have been copied in part, or nobody opened it for a year.'
              )
            : t(
                'teamShare.openFailed',
                'The team could not be opened. Check your connection and try again.'
              )}
      </Typography>
      {status === 'failed' && (
        <Button variant="contained" color="secondary" onClick={again}>
          {t('teamShare.again', 'Try again')}
        </Button>
      )}
      {status === 'gone' && (
        <Button
          component={RouterLink}
          to="/teams"
          variant="outlined"
          color="inherit"
        >
          {t('teamLink.toTeams', 'Go to Teams')}
        </Button>
      )}
    </Box>
  )
}
