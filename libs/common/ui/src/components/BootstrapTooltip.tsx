import type { TooltipProps } from '@mui/material'
import { Skeleton, styled, Tooltip, tooltipClasses } from '@mui/material'
import type { ReactNode, Ref, RefObject } from 'react'
import { forwardRef, Suspense, useEffect, useRef } from 'react'

type Popper = NonNullable<TooltipProps['PopperProps']>['popperRef'] extends
  | Ref<infer T>
  | undefined
  ? T
  : never

/**
 * Keep lazily loaded tooltip content from suspending the page that owns the trigger, and in the
 * window when it is larger than what stood in for it.
 */
export const SuspenseTooltip = forwardRef<unknown, TooltipProps>(
  function SuspenseTooltip({ title, PopperProps, ...props }, ref) {
    const popper = useRef<Popper>(null)
    return (
      <Tooltip
        {...props}
        ref={ref}
        PopperProps={{ popperRef: popper, ...PopperProps }}
        title={
          title && typeof title === 'object' ? (
            <Suspense fallback={<Skeleton variant="text" width={160} />}>
              <Placed popper={popper}>{title}</Placed>
            </Suspense>
          ) : (
            title
          )
        }
      />
    )
  }
)

/** Places the tooltip again whenever its content changes size */
function Placed({
  popper,
  children,
}: {
  popper: RefObject<Popper>
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => void popper.current?.update())
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [popper])
  return <div ref={box}>{children}</div>
}

export const BootstrapTooltip = styled(
  ({ className, ...props }: TooltipProps) => (
    <SuspenseTooltip {...props} arrow classes={{ popper: className }} />
  )
)(({ theme }) => {
  // A theme that styles its tooltips (dark panel, hairline border, shadow) keeps that look;
  // a theme that doesn't keeps the plain black one.
  const themed = !!theme.components?.MuiTooltip?.styleOverrides?.tooltip
  return {
    [`& .${tooltipClasses.arrow}`]: themed
      ? {}
      : { color: theme.palette.common.black },
    [`& .${tooltipClasses.tooltip}`]: {
      ...(themed ? {} : { backgroundColor: theme.palette.common.black }),
      maxWidth: 500,
    },
  }
})
