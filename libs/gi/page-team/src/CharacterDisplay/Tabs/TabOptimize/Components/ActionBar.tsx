import { useMediaQueryUp } from '@genshin-optimizer/common/react-util'
import { useBottomBar } from '@genshin-optimizer/common/ui'
import { Box, ButtonGroup } from '@mui/material'
import type { ReactNode } from 'react'

/**
 * The tab's footer: sticks to the bottom of the screen while the filters above are being set, so
 * choosing the target and generating never needs a scroll; settles in place above the results once
 * they are scrolled into view. While stuck, the floating buttons (Feedback) sit above it.
 * Below md the target gets a row, the build and thread counts another, the rest a third.
 */
export function ActionBar({
  target,
  builds,
  threads,
  gpu,
  notify,
  generate,
}: {
  target: ReactNode
  builds: ReactNode
  threads: ReactNode
  gpu: ReactNode
  notify: ReactNode
  generate: ReactNode
}) {
  const narrow = ['xs', 'sm'].includes(useMediaQueryUp())
  const ref = useBottomBar<HTMLDivElement>()
  return (
    <Box
      ref={ref}
      sx={{
        position: 'sticky',
        bottom: 8,
        zIndex: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        p: 1,
        borderRadius: 1.5,
        bgcolor: 'rgba(12, 16, 32, 0.96)',
        outline: '1px solid rgba(160, 180, 255, 0.14)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
      }}
    >
      {narrow ? (
        <>
          {target}
          <ButtonGroup fullWidth>
            {builds}
            {threads}
          </ButtonGroup>
          <ButtonGroup sx={{ '& > :last-child': { flexGrow: 1 } }}>
            {gpu}
            {notify}
            {generate}
          </ButtonGroup>
        </>
      ) : (
        <ButtonGroup>
          {target}
          {builds}
          {threads}
          {gpu}
          {notify}
          {generate}
        </ButtonGroup>
      )}
    </Box>
  )
}
