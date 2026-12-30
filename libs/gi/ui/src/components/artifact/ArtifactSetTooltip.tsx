import { lazyPart } from '@genshin-optimizer/common/react-util'
import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import type { TooltipProps } from '@mui/material'
import { Skeleton } from '@mui/material'
import { Suspense } from 'react'

const SetToolTipTitle = lazyPart(() =>
  import('./ArtifactSetTooltipTitle.js').then((m) => ({
    default: m.SetToolTipTitle,
  }))
)

/** Tooltips that open and close quickly (a short fade instead of MUI's slower grow) */
export const quickTooltipProps = {
  TransitionProps: { timeout: { enter: 140, exit: 90 } },
} as const

export function ArtifactSetTooltip({
  children,
  setKey,
  numInSet = 5,
  placement = 'top',
}: {
  children: JSX.Element
  setKey: ArtifactSetKey
  numInSet?: number
  placement?: TooltipProps['placement']
}) {
  return (
    <BootstrapTooltip
      placement={placement}
      title={<ArtifactSetTooltipContent setKey={setKey} numInSet={numInSet} />}
      disableInteractive
      {...quickTooltipProps}
    >
      {children}
    </BootstrapTooltip>
  )
}
export function ArtifactSetTooltipContent({
  setKey,
  numInSet = 5,
}: {
  setKey: ArtifactSetKey
  numInSet?: number
}) {
  return (
    <Suspense
      fallback={<Skeleton variant="rectangular" width={100} height={100} />}
    >
      <SetToolTipTitle numInSet={numInSet} setKey={setKey} />
    </Suspense>
  )
}
