import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'

/** A talent's or constellation's icon in a ring; one not unlocked is greyed */
export function TalentIcon({
  src,
  locked = false,
  size,
}: {
  src: string | undefined
  locked?: boolean
  size: number
}) {
  return (
    <Box
      component="img"
      src={src}
      alt=""
      sx={(theme) => ({
        display: 'block',
        flexShrink: 0,
        width: size,
        height: size,
        p: 0.375,
        borderRadius: '50%',
        bgcolor: giTokens.panelDark,
        boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, locked ? 0.1 : 0.28)}`,
        ...(locked && { filter: 'grayscale(1)', opacity: 0.5 }),
      })}
    />
  )
}
