import { useBuild, useBuildTc, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import UnfoldMoreRoundedIcon from '@mui/icons-material/UnfoldMoreRounded'
import type { SxProps, Theme } from '@mui/material'
import { alpha, Box, ButtonBase, Tooltip } from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { focusSx, quickSx, tokens } from '../TeamOptimize/ui'
import { BuildKindIcon, buildKindLabel } from './buildKinds'
import { type BuildKind, buildTcKindOf } from './buildOptions'
import { QuickBuildSwitcher } from './QuickBuildSwitcher'

/** The kind and name of a member's build in use */
export function useActiveBuild(teamId: string, teamCharId: string) {
  const { t } = useTranslation('page_team')
  const team = useTeam(teamId)
  const datum = team?.loadoutData.find((d) => d?.teamCharId === teamCharId)
  const build = useBuild(datum?.buildType === 'real' ? datum.buildId : '')
  const buildTc = useBuildTc(datum?.buildType === 'tc' ? datum.buildTcId : '')
  const kind: BuildKind =
    datum?.buildType === 'tc' && buildTc
      ? buildTcKindOf(buildTc)
      : datum?.buildType === 'real' && build
        ? 'saved'
        : 'equipped'
  const name =
    kind === 'equipped'
      ? t('buildSwitch.equippedName', 'Equipped')
      : (kind === 'saved' ? build?.name : buildTc?.name) ||
        // (a theorycraft build is one of the saved builds)
        buildKindLabel(t, kind === 'tc' ? 'saved' : kind)
  const description =
    (kind === 'saved' ? build?.description : buildTc?.description) ?? ''
  return { datum, kind, name, description }
}

/**
 * The member's build as a pill (its kind's icon, its name): opens the quick switcher. `locked`:
 * why it can't be switched now (a run in progress).
 */
export function BuildPill({
  teamId,
  teamCharId,
  locked,
  footer,
  dense = false,
  fullWidth = false,
  sx,
}: {
  teamId: string
  teamCharId: string
  locked?: string
  /** Actions under the switcher's list */
  footer?: (close: () => void) => ReactNode
  /** The Team optimize strip's size (30 px) */
  dense?: boolean
  fullWidth?: boolean
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { kind, name, description } = useActiveBuild(teamId, teamCharId)
  const close = () => setAnchor(null)
  const tip = locked ?? (description || '')
  const outerSx = Array.isArray(sx) ? sx : [sx]
  const pill = (
    <ButtonBase
      disabled={!!locked}
      aria-haspopup="menu"
      aria-expanded={!!anchor}
      aria-label={t('buildSwitch.pillLabel', {
        defaultValue: 'Build: {{name}}. Switch build',
        name,
      })}
      onClick={(e) => setAnchor(e.currentTarget)}
      sx={[
        (theme) => ({
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: 0.75,
          minWidth: 0,
          maxWidth: fullWidth ? '100%' : 280,
          width: fullWidth ? '100%' : undefined,
          height: dense ? 30 : 36,
          pl: 1,
          pr: 0.5,
          borderRadius: tokens.radius.control,
          fontSize: dense ? 12.5 : 13.5,
          fontWeight: 600,
          color: 'text.primary',
          bgcolor: alpha(theme.palette.text.primary, 0.03),
          boxShadow: `inset 0 0 0 1px ${anchor ? alpha(theme.palette.primary.main, 0.6) : tokens.hairlineStrong}`,
          ...quickSx,
          ...focusSx,
          '&:hover': {
            bgcolor: alpha(giTokens.parchment, 0.06),
            boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.28)}`,
          },
          '&.Mui-disabled': { opacity: 0.55 },
        }),
        ...(tip ? [{ flex: 1, maxWidth: '100%' }] : outerSx),
      ]}
    >
      <BuildKindIcon kind={kind} sx={{ fontSize: dense ? 15 : 17 }} />
      <Box
        component="span"
        sx={{
          minWidth: 0,
          flex: fullWidth ? 1 : '0 1 auto',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          textAlign: 'left',
        }}
      >
        {name}
      </Box>
      <UnfoldMoreRoundedIcon
        sx={{ fontSize: dense ? 15 : 17, color: 'text.secondary', ml: 'auto' }}
      />
    </ButtonBase>
  )
  return (
    <>
      {tip ? (
        <Tooltip arrow title={tip}>
          <Box
            component="span"
            sx={[
              {
                display: 'inline-flex',
                minWidth: 0,
                maxWidth: fullWidth ? '100%' : 280,
                width: fullWidth ? '100%' : undefined,
              },
              ...outerSx,
            ]}
          >
            {pill}
          </Box>
        </Tooltip>
      ) : (
        pill
      )}
      <QuickBuildSwitcher
        teamId={teamId}
        teamCharId={teamCharId}
        anchorEl={anchor}
        open={!!anchor}
        onClose={close}
        footer={footer?.(close)}
      />
    </>
  )
}
