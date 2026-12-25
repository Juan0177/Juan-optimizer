import {
  isPlainLeftClick,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { CharacterName, DataContext, MemberArt } from '@genshin-optimizer/gi/ui'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import {
  alpha,
  Box,
  Button,
  IconButton,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ComponentProps, MouseEvent } from 'react'
import {
  Suspense,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { BuildPill } from '../BuildSwitcher'
import { LevelsDialog } from '../LevelsDialog'
import { MemberBadges } from '../Members/MemberBadges'
import { TeamBuildCardButton } from '../TeamBuildCardButton'
import { EquipMemberBuildButton } from '../TeamOptimize/EquipBuilds'
import { focusSx, hairline, tokens } from '../TeamOptimize/ui'
import { MemberDps } from '../TeamPage/MemberCard'
import { openBuildStudio } from './BuildStudio'
import { LoadoutDialog } from './LoadoutDialog'
import { useRotationTarget } from './RotationTarget'

/**
 * The open member on each of its tabs: who it is, its build and its part of the team's DPS, and
 * the tabs
 */
export function CharacterHeader({ tab }: { tab?: string }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamId,
    teamCharId,
    loadoutDatum,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const { data } = useContext(DataContext)
  const member = useMemo(
    () =>
      teamOptMembers(database, teamId).find(
        (m) => m.characterKey === characterKey
      ),
    // (its character, build and gear are read from the data)
    [database, teamId, characterKey, loadoutDatum, data]
  )
  const rotation = useRotationTarget()
  const request = rotation?.request
  useEffect(() => request?.(), [request])
  if (!member) return null
  return (
    <Box
      component="header"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        bgcolor: tokens.panel,
        border: hairline,
        borderRadius: tokens.radius.panel,
      }}
    >
      <HeaderArt characterKey={characterKey} />
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 2,
          rowGap: 1.25,
          minHeight: 88,
          px: { xs: 1.5, sm: 2 },
          pt: 1.5,
          pb: 1.25,
        }}
      >
        <Box
          sx={{
            minWidth: 0,
            mr: 'auto',
            textShadow: '0 2px 18px rgba(0, 0, 0, .6)',
          }}
        >
          <Typography
            noWrap
            component="h2"
            sx={{
              fontSize: { xs: 20, sm: 23 },
              fontWeight: 750,
              letterSpacing: '-0.022em',
              lineHeight: 1.15,
            }}
          >
            <CharacterName characterKey={characterKey} gender={gender} />
          </Typography>
          <EditableBadges member={member} data={data} />
        </Box>
        {rotation?.hasRotation && (
          <MemberDps
            damage={rotation.figures?.member}
            total={rotation.figures?.team}
          />
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            minWidth: 0,
            flexBasis: { xs: '100%', sm: 'auto' },
          }}
        >
          <BuildPill
            teamId={teamId}
            teamCharId={teamCharId}
            sx={{
              flex: { xs: '1 1 0', sm: '0 1 auto' },
              maxWidth: { sm: 300 },
            }}
            footer={(close) => (
              <Button
                size="small"
                color="inherit"
                startIcon={<ViewModuleRoundedIcon />}
                onClick={() => {
                  close()
                  openBuildStudio(teamId, teamCharId)
                }}
              >
                {t('buildSwitch.manage', 'All builds…')}
              </Button>
            )}
          />
          <EquipMemberBuildButton teamId={teamId} characterKey={characterKey} />
          <TeamBuildCardButton />
          <LoadoutButton />
        </Box>
      </Box>
      <MemberTabs tab={tab} isTc={member.isTc} />
    </Box>
  )
}

/** How long the levels dialog stays ready once nobody is at the badges and it is closed (ms) */
const KEEP_READY = 5000

/**
 * Its level, constellation and talents, and the dialog they open: made as the pointer comes to them,
 * so that a click only shows it
 */
function EditableBadges(
  props: Pick<ComponentProps<typeof MemberBadges>, 'member' | 'data'>
) {
  const [editing, setEditing] = useState(false)
  const close = useCallback(() => setEditing(false), [])
  // (counts up with each approach: the wait starts anew)
  const [near, setNear] = useState(0)
  useEffect(() => {
    if (!near || editing) return undefined
    const timer = setTimeout(() => setNear(0), KEEP_READY)
    return () => clearTimeout(timer)
  }, [near, editing])
  return (
    <>
      <MemberBadges
        {...props}
        editing={editing}
        onNear={() => startTransition(() => setNear((n) => n + 1))}
        onClick={() => setEditing(true)}
      />
      {(editing || !!near) && (
        <Suspense fallback={null}>
          <LevelsDialog open={editing} onClose={close} />
        </Suspense>
      )}
    </>
  )
}

/** Its art behind the bar's middle, out of the way of its text */
function HeaderArt({
  characterKey,
}: {
  characterKey: Parameters<typeof MemberArt>[0]['characterKey']
}) {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        top: 0,
        left: 0,
        height: 92,
        width: { xs: '100%', sm: 440, lg: 640 },
        pointerEvents: 'none',
        maskImage: {
          xs: 'linear-gradient(90deg, transparent 20%, #000 60%, transparent), linear-gradient(180deg, #000 40%, transparent)',
          sm: 'linear-gradient(90deg, transparent 12%, #000 48%, #000 62%, transparent), linear-gradient(180deg, #000 60%, transparent)',
        },
        maskComposite: 'intersect',
        opacity: 0.75,
      }}
    >
      <MemberArt
        characterKey={characterKey}
        zoom={0.9}
        anchorX={0.56}
        anchorY={0.4}
        sizes="640px"
      />
    </Box>
  )
}

/** The loadout's settings: its bonus stats, custom targets and name; which one, when it has several */
function LoadoutButton() {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const {
    teamChar: { key, name },
  } = useContext(TeamCharacterContext)
  const [open, setOpen] = useState(false)
  const several =
    database.teamChars.values.filter((c) => c.key === key).length > 1
  const label = t('loadout.edit')
  return (
    <>
      <Tooltip
        arrow
        title={
          several
            ? t('teamPage.loadoutSettings', {
                defaultValue: '{{label}}: {{name}}',
                label,
                name,
              })
            : label
        }
      >
        <IconButton
          aria-label={label}
          onClick={() => setOpen(true)}
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: tokens.radius.control,
            color: 'text.secondary',
            boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
            '&:hover': { color: 'text.primary', bgcolor: tokens.hover },
            ...focusSx,
          }}
        >
          <TuneRoundedIcon sx={{ fontSize: 19 }} />
        </IconButton>
      </Tooltip>
      {open && <LoadoutDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function MemberTabs({ tab, isTc }: { tab?: string; isTc: boolean }) {
  const { t } = useTranslation('page_character')
  // (the clicked tab is selected at once; its panel renders in the navigation's transition)
  const [value, select] = useOptimisticValue(tab ?? 'overview')
  const tabs = [
    ['overview', '', isTc ? t('tabs.theorycraft') : t('tabs.overview')],
    ['talent', 'talent', t('tabs.talent')],
    ['optimize', 'optimize', t('tabs.optimize')],
    ['upopt', 'upopt', t('tabs.upopt')],
  ] as const
  return (
    <Tabs
      component="nav"
      value={value}
      variant="scrollable"
      scrollButtons={false}
      onChange={(e, clicked: string) => {
        // (a modified click opens the tab in a new browser tab instead)
        if (isPlainLeftClick(e as unknown as MouseEvent)) select(clicked)
      }}
      sx={(theme) => ({
        position: 'relative',
        minHeight: 0,
        px: { xs: 0.5, sm: 1 },
        borderTop: hairline,
        bgcolor: alpha(theme.palette.common.black, 0.12),
        '& .MuiTab-root': {
          minHeight: 42,
          minWidth: 0,
          px: 1.5,
          fontSize: 14,
          fontWeight: 600,
          color: 'text.secondary',
          transition: 'color .12s',
          '&:hover': { color: 'text.primary' },
          '&.Mui-selected': { color: 'primary.light' },
        },
        '& .MuiTabs-indicator': { height: 2, borderRadius: 1 },
      })}
    >
      {tabs.map(([key, to, label]) => (
        <Tab
          key={key}
          value={key}
          label={label}
          component={RouterLink}
          to={to}
        />
      ))}
    </Tabs>
  )
}
