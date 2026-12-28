import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { TeamOptimizeIcon } from '@genshin-optimizer/gi/ui'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import type { ButtonProps, Theme } from '@mui/material'
import { alpha, Box, Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { tokens } from '../../../../TeamOptimize/ui'

type Severity = 'info' | 'warning'

/** Its own colour, apart from the settings around it */
const toneOf = (severity: Severity) => (theme: Theme) =>
  severity === 'info' ? giTokens.signal : theme.palette.warning.light

const buttonSx = (severity: Severity) => (theme: Theme) => {
  const tone = toneOf(severity)(theme)
  return {
    flexShrink: 0,
    whiteSpace: 'nowrap',
    color: tone,
    borderColor: alpha(tone, 0.45),
    bgcolor: alpha(tone, 0.08),
    '&:hover': { borderColor: tone, bgcolor: alpha(tone, 0.18) },
  }
}

/** Something to do about an advice right here */
export function AdviceButton(
  props: Omit<ButtonProps, 'size' | 'variant' | 'color' | 'sx'>
) {
  return (
    <Button
      size="small"
      variant="outlined"
      color="inherit"
      {...props}
      sx={buttonSx('info')}
    />
  )
}

function OpenTeamOptimize({
  severity,
  teamId: given,
  children,
  sx,
  ...props
}: ButtonProps & { severity: Severity; teamId?: string }) {
  const { t } = useTranslation('page_character_optimize')
  const open = useContext(TeamCharacterContext)
  const teamId = given ?? open.teamId
  const label = t('rotationTarget.openTeamOpt', 'Open Team optimize')
  return (
    <Button
      component={RouterLink}
      to={`/teams/${teamId}/optimize`}
      size="small"
      variant="outlined"
      color="inherit"
      aria-label={label}
      {...props}
      sx={[buttonSx(severity), ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {children ?? label}
    </Button>
  )
}

const AdviceIcon = ({ severity }: { severity: Severity }) =>
  severity === 'info' ? (
    <TeamOptimizeIcon sx={{ fontSize: 20, color: toneOf(severity) }} />
  ) : (
    <WarningAmberRoundedIcon sx={{ fontSize: 20, color: toneOf(severity) }} />
  )

/** Why Team optimize is the better place for something, and the way there */
export function TeamOptimizeAdvice({
  severity = 'info',
  title,
  teamId,
  figure,
  children,
}: {
  severity?: Severity
  title?: ReactNode
  /** (the open member's team, if not said) */
  teamId?: string
  /** Shown before the button */
  figure?: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        // (on phones the button stands under the text)
        flexWrap: { xs: 'wrap', sm: 'nowrap' },
        columnGap: 1.5,
        rowGap: 1.25,
        px: { xs: 1.5, sm: 2 },
        py: 1.5,
        borderRadius: tokens.radius.panel,
        bgcolor: alpha(toneOf(severity)(theme), 0.09),
        boxShadow: `inset 0 0 0 1px ${alpha(toneOf(severity)(theme), 0.28)}`,
      })}
    >
      <Box
        aria-hidden
        sx={{
          display: 'grid',
          placeItems: 'center',
          width: 36,
          height: 36,
          flexShrink: 0,
          borderRadius: 1.25,
          bgcolor: (theme) => alpha(toneOf(severity)(theme), 0.14),
        }}
      >
        <AdviceIcon severity={severity} />
      </Box>
      <Box sx={{ flex: { xs: '1 0 calc(100% - 48px)', sm: 1 }, minWidth: 0 }}>
        {title && (
          <Typography
            sx={{ fontSize: 14, fontWeight: 600, lineHeight: '20px' }}
          >
            {title}
          </Typography>
        )}
        <Typography
          sx={{
            fontSize: 13,
            lineHeight: '18px',
            color: title ? 'text.secondary' : 'text.primary',
          }}
        >
          {children}
        </Typography>
      </Box>
      {figure}
      <OpenTeamOptimize
        severity={severity}
        teamId={teamId}
        sx={{ ml: { xs: figure ? 'auto' : 6, sm: 1 } }}
      />
    </Box>
  )
}

const LINE = 20

/** The same as a strip across the top of a bar, with `more` where all of it fits beside the rest */
export function TeamOptimizeAdviceLine({
  severity = 'info',
  more,
  action,
  children,
}: {
  severity?: Severity
  more?: ReactNode
  /** (the way to Team optimize, if not said) */
  action?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation('page_character_optimize')
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        px: { xs: 1.25, sm: 2 },
        py: { xs: 0.75, sm: 1.25 },
        fontSize: 13.5,
        lineHeight: `${LINE}px`,
        bgcolor: alpha(toneOf(severity)(theme), 0.13),
        borderBottom: `1px solid ${alpha(toneOf(severity)(theme), 0.3)}`,
      })}
    >
      <AdviceIcon severity={severity} />
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          ...(more && {
            display: 'flex',
            // (a second line is not shown)
            flexWrap: 'wrap',
            columnGap: 1.25,
            height: LINE,
            overflow: 'hidden',
            '& > span': {
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            },
          }),
        }}
      >
        <Box component="span" sx={{ fontWeight: more ? 600 : 500 }}>
          {children}
        </Box>
        {more && (
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {more}
          </Box>
        )}
      </Box>
      {action ?? (
        <OpenTeamOptimize severity={severity}>
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            {t('rotationTarget.openTeamOpt', 'Open Team optimize')}
          </Box>
          <Box component="span" sx={{ display: { sm: 'none' } }}>
            {t('teamOptAdvice.open', 'Open')}
          </Box>
        </OpenTeamOptimize>
      )}
    </Box>
  )
}
