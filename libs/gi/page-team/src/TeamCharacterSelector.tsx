import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  ModalWrapper,
  TextFieldLazy,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  CharAvatarSide,
  CharacterName,
  TeamIcon,
  TeamOptimizeIcon,
  TheorycraftIcon,
} from '@genshin-optimizer/gi/ui'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import BorderColorIcon from '@mui/icons-material/BorderColor'
import CloseIcon from '@mui/icons-material/Close'
import GroupsIcon from '@mui/icons-material/Groups'
import PersonIcon from '@mui/icons-material/Person'
import type { Theme } from '@mui/material'
import {
  alpha,
  Box,
  CardContent,
  CardHeader,
  CircularProgress,
  Divider,
  IconButton,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink, useNavigate } from 'react-router-dom'
import { kqmTheorycraftingEnabled } from './featureFlags'
import { TeamActions } from './TeamActions'
import { DrawnCheck } from './TeamOptimize/motion'
import { BetaBadge } from './TeamOptimize/ui'
import { useKqmProgress, useKqmRunning } from './TeamOptimize/useKqmRun'
export default memo(function TeamCharacterSelector({
  teamId,
  characterKey,
  tab = '',
  teamBuildMode,
}: {
  teamId: string
  characterKey?: CharacterKey
  tab?: string
  /** The open team build workflow. */
  teamBuildMode?: 'inventory' | 'kqm'
}) {
  const { t } = useTranslation(['page_team', 'ui', 'charNames_gen'])
  // (four names and the team's two tabs take about this much in one row)
  const compact = useMediaQuery((theme: Theme) => theme.breakpoints.down(1040))
  const narrow = useMediaQuery((theme: Theme) => theme.breakpoints.down('lg'))
  const navigate = useNavigate()
  const database = useDatabase()

  const { gender } = useDBMeta()
  const name = useTeam(teamId, (team) => team?.name)
  const description = useTeam(teamId, (team) => team?.description)
  const loadoutData = useTeam(teamId, (team) => team?.loadoutData) ?? []
  const [showEditor, onShowEditor, onHideEditor] = useBoolState()
  const [selected, select] = useOptimisticValue<string | number>(
    teamBuildMode === 'kqm'
      ? 'kqm'
      : teamBuildMode === 'inventory'
        ? 'teamOpt'
        : (characterKey ?? 'team')
  )

  return (
    // the page header of a team: the same type and spacing as PageHeader on the other pages
    <Box
      component="header"
      sx={{ px: 0.5, pt: { xs: 1.25, md: 2 }, pb: { xs: 1.25, md: 2 } }}
    >
      <TeamEditorModal
        teamId={teamId}
        show={showEditor}
        onClose={onHideEditor}
      />
      {/* title row: back to the team list, the team's name (renamed in place), its actions */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minWidth: 0,
          mb: { xs: 1.25, md: 1.75 },
        }}
      >
        <Tooltip title={t('ui:tabs.teams')}>
          <IconButton
            component={RouterLink}
            to="/teams"
            size="small"
            aria-label={t('ui:tabs.teams')}
            sx={{ ml: -0.75, color: 'text.secondary' }}
          >
            <ArrowBackRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Typography
          variant="h4"
          component="h1"
          noWrap
          sx={{
            fontSize: { xs: '1.375rem', md: '1.625rem' },
            fontWeight: 650,
            lineHeight: 1.2,
            minWidth: 0,
          }}
        >
          {name}
        </Typography>
        <Tooltip title={t('team.editNameDesc')}>
          <IconButton
            size="small"
            onClick={onShowEditor}
            aria-label={t('team.editNameDesc')}
            sx={{ color: 'text.secondary' }}
          >
            <BorderColorIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        {!!description && (
          <Typography
            color="text.secondary"
            noWrap
            sx={{ ml: 1, minWidth: 0, display: { xs: 'none', md: 'block' } }}
          >
            {description}
          </Typography>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <TeamActions
          teamId={teamId}
          builds={!teamBuildMode}
          kqm={teamBuildMode === 'kqm'}
        />
      </Box>
      {/* juanlab: schede squadrate come in Genshin Optimizer, ognuna col colore dell'elemento del personaggio */}
      <Tabs
        value={selected}
        // the clicked pill turns gold at once; the member renders in the navigation's transition
        onChange={(_e, clicked: string | number) => select(clicked)}
        // (every tab in view, in two rows if need be, never scrolled off; where there is little room
        // the members are their avatars)
        TabIndicatorProps={{ sx: { display: 'none' } }}
        sx={{
          minHeight: 0,
          '& .MuiTabs-flexContainer': {
            gap: 0.5,
            flexWrap: 'wrap',
          },
          // spazio per l'icona del personaggio, che sporge un poco in alto come in GO
          '& .MuiTabs-scroller': { pt: '12px' },
        }}
      >
        <Tab
          icon={<GroupsIcon />}
          iconPosition="start"
          value={'team'}
          label={t('teamSettings.tab.teamShort', 'Team')}
          onClick={() => navigate(`/teams/${teamId}/`)}
          sx={memberTabSx}
        />
        {loadoutData.map((loadoutDatum, ind) => {
          const teamCharKey =
            loadoutDatum &&
            database.teamChars.get(loadoutDatum?.teamCharId)?.key
          const ele = teamCharKey ? getCharEle(teamCharKey) : undefined
          return (
            <Tab
              icon={
                teamCharKey ? (
                  <CharAvatarSide characterKey={teamCharKey} />
                ) : (
                  <PersonIcon />
                )
              }
              sx={(theme) => ({
                ...memberTabSx(theme, ele && theme.palette[ele].main),
                ...(compact && { minWidth: 0, px: { xs: 0.5, sm: 1 } }),
              })}
              iconPosition="start"
              value={teamCharKey ?? ind}
              key={ind}
              disabled={!loadoutData[ind]}
              aria-label={
                teamCharKey
                  ? undefined
                  : t('teamSettings.tab.char', { count: ind + 1 })
              }
              title={
                compact && teamCharKey
                  ? t(
                      `charNames_gen:${charKeyToLocGenderedCharKey(teamCharKey, gender)}`
                    )
                  : undefined
              }
              label={
                teamCharKey ? (
                  // (its name is read out where only the avatar shows)
                  <Box
                    component="span"
                    sx={compact ? visuallyHidden : undefined}
                  >
                    <CharacterName characterKey={teamCharKey} gender={gender} />
                  </Box>
                ) : compact ? undefined : (
                  t('teamSettings.tab.char', { count: ind + 1 })
                )
              }
              onClick={() =>
                // conserve the current tab when switching to another character
                teamCharKey &&
                navigate(`/teams/${teamId}/${teamCharKey}/${tab}`)
              }
            />
          )
        })}
        {/* the whole team at once: set apart from the members */}
        <Tab
          icon={<TeamOptimizeIcon />}
          iconPosition="start"
          value="teamOpt"
          label={t('teamOpt.tab')}
          disabled={loadoutData.every((datum) => !datum)}
          onClick={() => navigate(`/teams/${teamId}/optimize`)}
          sx={(theme) => ({ ...memberTabSx(theme), ml: { xs: 0, sm: 1.5 } })}
        />
        {kqmTheorycraftingEnabled && (
          <Tab
            icon={<KqmTabIcon teamId={teamId} />}
            iconPosition="start"
            value="kqm"
            label={
              <>
                {narrow
                  ? t('teamOpt.kqm.shortTab', 'KQM')
                  : t('teamOpt.kqm.tab', 'KQM Theorycrafting')}
                <BetaBadge
                  label={t('teamOpt.kqm.beta', 'Beta')}
                  tip={t(
                    'teamOpt.kqm.betaTip',
                    'New and still being refined: results may change between versions.'
                  )}
                />
              </>
            }
            aria-label={t('teamOpt.kqm.tabBeta', 'KQM Theorycrafting (beta)')}
            disabled={loadoutData.every((datum) => !datum)}
            onClick={() => navigate(`/teams/${teamId}/kqm`)}
            sx={memberTabSx}
          />
        )}
      </Tabs>
    </Box>
  )
})

/**
 * The KQM tab's icon, or while a KQM run of the team is in progress (it goes on on other pages
 * and tabs) a ring with how far it is
 */
function KqmTabIcon({
  teamId,
  className,
}: {
  teamId: string
  /** The tab's icon class (its gap before the label) */
  className?: string
}) {
  const { t } = useTranslation('page_team')
  const running = useKqmRunning(teamId)
  const { step, progress } = useKqmProgress(teamId)
  // a run that just finished (seen running here): a check blooms in for a moment
  const [finished, setFinished] = useState(false)
  const wasRunning = useRef(running)
  useEffect(() => {
    const was = wasRunning.current
    wasRunning.current = running
    if (!was || running) return undefined
    setFinished(true)
    const timer = setTimeout(() => setFinished(false), 2600)
    return () => clearTimeout(timer)
  }, [running])
  if (!running && finished)
    return (
      <Box
        component="span"
        className={className}
        role="status"
        aria-label={t('teamOpt.kqm.finishedTab', 'KQM builds ready')}
        sx={(theme) => ({
          ...iconSlotSx,
          borderRadius: '50%',
          '@keyframes kqmTabDone': {
            '0%': {
              boxShadow: `0 0 0 0 ${alpha(theme.palette.success.main, 0.55)}`,
            },
            '100%': {
              boxShadow: `0 0 0 9px ${alpha(theme.palette.success.main, 0)}`,
            },
          },
          animation: 'kqmTabDone .9s ease-out 2',
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        })}
      >
        <DrawnCheck size={18} color={giTokens.signal} />
      </Box>
    )
  if (!running) return <TheorycraftIcon className={className} />
  const percent = Math.round(progress * 100)
  return (
    <Box
      component="span"
      className={className}
      sx={{ ...iconSlotSx, position: 'relative' }}
    >
      {/* (the ring's track) */}
      <CircularProgress
        variant="determinate"
        value={100}
        size={18}
        thickness={5}
        aria-hidden
        sx={(theme) => ({
          position: 'absolute',
          inset: 0,
          m: 'auto',
          color: alpha(theme.palette.text.primary, 0.14),
        })}
      />
      <CircularProgress
        variant={step ? 'determinate' : 'indeterminate'}
        value={percent}
        size={18}
        thickness={5}
        aria-label={t('teamOpt.kqm.runningTab', {
          defaultValue: 'KQM builds running: {{percent}}%',
          percent,
        })}
        sx={{
          color: 'primary.main',
          // (1% a step: easing each would draw the page on every frame of a run)
          '& .MuiCircularProgress-circleDeterminate': { transition: 'none' },
        }}
      />
    </Box>
  )
}

/** The KQM tab icon's place: the same in every state (idle, running, finished), so no tab moves */
const iconSlotSx = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 24,
  height: 24,
  flexShrink: 0,
} as const

/**
 * juanlab: una scheda (membro, squadra, ottimizzazione, KQM) squadrata come in Genshin Optimizer: bordo e
 * tinta del colore dell'elemento del personaggio (oro per le altre), e una barra in basso su quella aperta.
 */
function memberTabSx(theme: Theme, color?: string) {
  const { primary, text } = theme.palette
  const c = color ?? primary.main
  return {
    minHeight: 44,
    py: 0.75,
    px: 1.75,
    borderRadius: 1,
    overflow: 'visible',
    fontWeight: 600,
    color: text.secondary,
    backgroundColor: alpha(c, 0.08),
    // WCAG 2.1 (1.4.11): il bordo pieno dell'elemento resta sopra 3:1 sul pannello per ogni elemento
    border: `1px solid ${c}`,
    transition:
      'background-color 150ms ease, border-color 150ms ease, color 150ms ease',
    '&:hover': {
      color: text.primary,
      backgroundColor: alpha(c, 0.16),
    },
    // focus da tastiera ben visibile (WCAG 2.4.7)
    '&.Mui-focusVisible': {
      outline: `2px solid ${text.primary}`,
      outlineOffset: 2,
    },
    '&.Mui-selected': {
      color: `${text.primary} !important`,
      backgroundColor: alpha(c, 0.28),
      boxShadow: `inset 0 -3px 0 ${c}`,
    },
    '&.Mui-disabled': { opacity: 0.45 },
  }
}
function TeamEditorModal({
  teamId,
  show,
  onClose,
}: {
  teamId: string
  show: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const team = useTeam(teamId)!
  const handleName = (teamName: string): void => {
    database.teams.set(teamId, { name: teamName })
  }
  const handleDesc = (teamDesc: string): void => {
    database.teams.set(teamId, { description: teamDesc })
  }
  // (the fields save when they lose focus: closing with Escape or ✕ keeps what was typed)
  const close = () => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur()
    onClose()
  }
  return (
    <ModalWrapper
      open={show}
      onClose={close}
      aria-label={t('team.editNameDesc')}
    >
      <CardThemed>
        <CardHeader
          title={t('team.editNameDesc')}
          avatar={<TeamIcon />}
          titleTypographyProps={{ variant: 'h6' }}
          action={
            <IconButton
              onClick={close}
              aria-label={t('teamOpt.editor.close', 'Close')}
            >
              <CloseIcon />
            </IconButton>
          }
        />
        <Divider />
        <CardContent>
          <Box display="flex" flexDirection="column" gap={2} sx={{ mt: 2 }}>
            <TextFieldLazy
              label={t('team.name')}
              value={team.name}
              onChange={(teamName) => handleName(teamName)}
              autoFocus
            />
            <TextFieldLazy
              label={t('team.desc')}
              value={team.description}
              onChange={(teamDesc) => handleDesc(teamDesc)}
              multiline
              minRows={4}
            />
          </Box>
        </CardContent>
      </CardThemed>
    </ModalWrapper>
  )
}
