import { seconds } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import { alpha, Box, ButtonBase, Typography } from '@mui/material'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { laneColor } from './laneColors'
import { MemberAvatar } from './MemberAvatar'
import {
  Disclosure,
  focusSx,
  hairline,
  numSx,
  quickSx,
  rowHoverSx,
  selectedSx,
  tokens,
  type,
} from './ui'

export const caption = {
  ...type.label,
  ...numSx,
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
} as const
export const line = {
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  minWidth: 0,
} as const

export function FrameDisclosure({
  title,
  children,
  info,
  count,
}: {
  title: ReactNode
  children: ReactNode
  info?: ReactNode
  count?: number
}) {
  const [open, setOpen] = useState(false)
  return (
    <Disclosure
      label={title}
      count={count}
      info={info}
      open={open}
      onToggle={() => setOpen(!open)}
      sx={{ borderTop: hairline, pt: 1 }}
    >
      {children}
    </Disclosure>
  )
}

export const frameRow =
  (selected: boolean) => (theme: import('@mui/material').Theme) => ({
    ...line,
    ...quickSx,
    px: 1.5,
    minHeight: 44,
    borderRadius: tokens.radius.control,
    ...(selected ? selectedSx(theme) : rowHoverSx),
  })
export function FrameSplit({
  list,
  detail,
  active,
  back,
  identity,
}: {
  list: ReactNode
  detail?: ReactNode
  active: boolean
  back: () => void
  identity?: string
}) {
  const { t } = useTranslation('page_team')
  const show = !!detail && active
  return (
    <Box sx={{ display: 'flex', minHeight: 0, flex: 1 }}>
      <Box
        sx={{
          display: { xs: show ? 'none' : 'flex', md: 'flex' },
          flexDirection: 'column',
          width: { xs: '100%', md: '36%' },
          minWidth: 0,
          borderRight: { md: hairline },
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? tokens.inset : 'action.hover',
        }}
      >
        {list}
      </Box>
      <Box
        component="section"
        key={identity}
        sx={{
          flex: 1,
          minWidth: 0,
          display: { xs: show ? 'block' : 'none', md: 'block' },
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          px: { xs: 2, sm: 3, md: 3.5 },
          pt: { xs: 1, md: 3 },
          pb: 3,
        }}
      >
        <ButtonBase
          onClick={back}
          sx={{
            ...line,
            ...caption,
            ...focusSx,
            display: { md: 'none' },
            mb: 1,
            minHeight: 36,
            pr: 1,
          }}
        >
          <ArrowBackRoundedIcon fontSize="small" />
          {t('teamOpt.frames.back', 'Back to list')}
        </ButtonBase>
        {detail}
      </Box>
    </Box>
  )
}
export function FrameHeading({
  member,
  title,
  sub,
  frames,
  control,
}: {
  member: CharacterKey
  title: ReactNode
  sub: ReactNode
  frames: number
  control?: ReactNode
}) {
  return (
    <Box sx={{ ...line, gap: 1.5, mb: 2 }}>
      <Box
        sx={(theme) => ({
          display: 'flex',
          flexShrink: 0,
          borderRadius: '50%',
          p: '2px',
          bgcolor: alpha(laneColor(theme, member), 0.1),
          boxShadow: `0 0 0 1px ${alpha(laneColor(theme, member), 0.65)}`,
        })}
      >
        <MemberAvatar characterKey={member} size={44} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        <Typography component="h3" sx={type.step}>
          {title}
        </Typography>
        <Box sx={{ ...caption, mt: 0.375 }}>{sub}</Box>
      </Box>
      <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
        {control ?? (
          <Typography sx={type.figure}>
            {seconds(frames)}
            <Box
              component="span"
              sx={{ ...type.title, color: 'text.secondary' }}
            >
              {' '}
              s
            </Box>
          </Typography>
        )}
        {control && <Box sx={caption}>{seconds(frames)} s</Box>}
      </Box>
    </Box>
  )
}

export function FrameCode({
  children,
  edited,
}: {
  children: ReactNode
  edited?: boolean
}) {
  return (
    <Box
      component="span"
      sx={{
        ...numSx,
        flexShrink: 0,
        px: 0.6,
        minWidth: 34,
        maxWidth: 96,
        py: 0.25,
        borderRadius: 1,
        bgcolor: 'action.selected',
        fontSize: 13,
        fontWeight: 650,
        color: edited ? 'primary.main' : 'text.primary',
        textAlign: 'center',
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Box>
  )
}
