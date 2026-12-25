import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { CharacterName, SheetStats } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import type { BoxProps, ButtonBaseProps } from '@mui/material'
import { Box, Button, Skeleton, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { GearRatingProvider } from '../Benchmark/GearRatingProvider'
import { BuildPill } from '../BuildSwitcher'
import { openBuildStudio } from '../CharacterDisplay/BuildStudio'
import { MemberBadges } from '../Members/MemberBadges'
import { MemberGrip } from '../Members/MemberGrip'
import { MemberMenu } from '../Members/MemberMenu'
import type { MemberActions } from '../Members/useRoster'
import { memberTileSx, TileArt, tileStrip } from '../TeamOptimize/bento'
import { formatRateShort, formatShare } from '../TeamOptimize/format'
import { finePointer } from '../TeamOptimize/motion'
import { focusSx, hairline, numSx, tokens } from '../TeamOptimize/ui'
import { MemberGear } from './MemberGear'

/**
 * A member on its team's page: who it is and its part of the team's DPS, its build with its gear,
 * and its own stats
 */
export function MemberCard({
  teamId,
  member,
  teamData,
  sheet,
  damage,
  total,
  rotationTime,
  hasRotation,
  actions,
  onEdit,
  grip,
  head,
}: {
  teamId: string
  member: TeamOptMember
  teamData: TeamData | undefined
  /** Its stats without buffs (undefined: being worked out) */
  sheet: UIData | undefined
  /** Its damage in the rotation, and the team's (undefined: being worked out) */
  damage: number | undefined
  total: number | undefined
  rotationTime: number
  hasRotation: boolean
  actions: MemberActions
  /** Opens its setup */
  onEdit: () => void
  /** What moves it in the team (none: it is alone) */
  grip?: ButtonBaseProps
  /** For its header, which a mouse can take it by too */
  head?: Pick<BoxProps, 'onPointerDown'>
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const { characterKey, teamCharId } = member
  const to = `/teams/${teamId}/${characterKey}`
  return (
    <Box
      data-member={characterKey}
      sx={(theme) => ({
        ...memberTileSx(theme, false),
        p: 1.75,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
      })}
    >
      <TileArt characterKey={characterKey} variant="support" />
      <Box
        {...head}
        sx={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          minHeight: tileStrip('support') - 34,
          textShadow: '0 2px 18px rgba(0, 0, 0, .55)',
          ...(grip && {
            [finePointer]: { cursor: 'grab', userSelect: 'none' },
          }),
        }}
      >
        {grip && <MemberGrip characterKey={characterKey} {...grip} />}
        <Box sx={{ minWidth: 0, mr: 'auto' }}>
          <Box
            component={RouterLink}
            to={to}
            sx={{
              display: 'flex',
              alignItems: 'center',
              minWidth: 0,
              color: 'text.primary',
              textDecoration: 'none',
              borderRadius: 1,
              ...focusSx,
              '& svg': {
                fontSize: 20,
                color: 'text.secondary',
                transition: `transform .2s ${tokens.ease}`,
              },
              '&:hover svg': {
                color: 'text.primary',
                transform: 'translateX(2px)',
              },
            }}
          >
            <Typography
              noWrap
              component="h2"
              sx={{
                fontSize: 19,
                fontWeight: 750,
                letterSpacing: '-0.02em',
                lineHeight: 1.2,
              }}
            >
              <CharacterName characterKey={characterKey} gender={gender} />
            </Typography>
            <ChevronRightRoundedIcon />
          </Box>
          <MemberBadges
            member={member}
            data={teamData?.[characterKey]?.target}
            label={t('member.edit', 'Edit levels and gear…')}
            onClick={onEdit}
          />
        </Box>
        {hasRotation && (
          <MemberDps
            damage={damage}
            total={total}
            rotationTime={rotationTime}
          />
        )}
      </Box>
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          gap: 0.75,
          minWidth: 0,
        }}
      >
        <BuildPill
          teamId={teamId}
          teamCharId={teamCharId}
          fullWidth
          sx={{ flex: 1, minWidth: 0, maxWidth: '100%' }}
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
        <MemberMenu
          teamId={teamId}
          member={member}
          actions={actions}
          onEdit={onEdit}
        />
      </Box>
      <Box
        component={RouterLink}
        to={to}
        tabIndex={-1}
        sx={{
          position: 'relative',
          zIndex: 1,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          // (no gear yet: its empty place reaches the stats)
          flexGrow: 1,
          color: 'inherit',
          textDecoration: 'none',
          '& .g-face': { cursor: 'inherit' },
        }}
      >
        <GearRatingProvider teamId={teamId} characterKey={characterKey}>
          <MemberGear member={member} />
        </GearRatingProvider>
      </Box>
      <Box sx={{ mt: 'auto', pt: 1.25, borderTop: hairline }}>
        <SheetStats wide data={sheet} />
      </Box>
    </Box>
  )
}

/** Its part of the rotation's DPS */
export function MemberDps({
  damage,
  total,
  rotationTime,
}: {
  damage: number | undefined
  total: number | undefined
  /** What `damage` is dealt in (undefined: it is DPS already) */
  rotationTime?: number
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip
      arrow
      title={t('teamOpt.result.shareDps', 'Its share of the team’s DPS')}
    >
      <Box sx={{ flexShrink: 0, textAlign: 'right', ...numSx }}>
        <Typography
          component="span"
          sx={{
            display: 'block',
            minWidth: 56,
            fontSize: 22,
            fontWeight: 750,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
            ...numSx,
          }}
        >
          {damage === undefined ? (
            <Skeleton />
          ) : (
            formatRateShort(damage, rotationTime)
          )}
        </Typography>
        <Typography
          component="span"
          sx={{
            display: 'block',
            mt: 0.25,
            fontSize: 12,
            fontWeight: 550,
            whiteSpace: 'nowrap',
            color: 'text.secondary',
            ...numSx,
          }}
        >
          {t('teamOpt.result.dpsUnit', 'DPS')}
          {damage !== undefined &&
            !!total &&
            ` · ${formatShare(damage / total)}`}
        </Typography>
      </Box>
    </Tooltip>
  )
}
