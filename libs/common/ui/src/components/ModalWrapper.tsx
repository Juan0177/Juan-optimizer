import type { ContainerProps, ModalProps } from '@mui/material'
import { Container, Fade, Modal, styled } from '@mui/material'
import type { ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react'

const ModalContainer = styled(Container)(() => ({
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  minHeight: '100vh',
  // (the visible screen: on phones 100vh runs under the browser's bottom bar)
  '@supports (height: 100dvh)': { minHeight: '100dvh' },
  ':focus': {
    outline: 'None',
  },
  // opens with a short rise instead of appearing at once
  '@keyframes modalWrapperIn': {
    from: { opacity: 0, transform: 'translateY(12px) scale(.978)' },
    to: { opacity: 1, transform: 'none' },
  },
  // Allow clicking on the Container to exit modal
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'auto' },
  '&[data-closing] > *': { pointerEvents: 'none' },
  // (only while open: one kept mounted rises each time it opens)
  '&[data-open] > *': {
    // (on the content, not the container the modal focuses: focusing a scaled, taller-than-screen
    // container scrolls to its shifted top, and the dialog opens with its top cut off)
    animation: 'modalWrapperIn .24s cubic-bezier(.2, .8, .2, 1) backwards',
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  },
}))

type ModalWrapperProps = ModalProps & {
  containerProps?: ContainerProps
}
export function ModalWrapper({
  children,
  containerProps,
  'aria-label': label,
  'aria-labelledby': labelledBy,
  open: isAskedFor,
  ...props
}: ModalWrapperProps) {
  const presence = useContext(ModalPresenceContext)
  const open = isAskedFor && (presence?.open ?? true)
  const container = (
    <ModalContainer
      role="dialog"
      data-open={open || undefined}
      data-closing={(presence && !open) || undefined}
      aria-modal
      aria-label={label}
      aria-labelledby={labelledBy}
      sx={{ p: { xs: 1 } }}
      {...containerProps}
    >
      {presence ? (
        <ModalPresenceContext.Provider value={undefined}>
          {children}
        </ModalPresenceContext.Provider>
      ) : (
        children
      )}
    </ModalContainer>
  )
  return (
    <Modal
      sx={{
        overflow: 'auto',
        // (desktop only: a blur over the whole page costs phones frames)
        '@media (hover: hover) and (pointer: fine)': {
          '& > .MuiBackdrop-root:not(.MuiBackdrop-invisible)': {
            backdropFilter: 'blur(4px)',
          },
        },
        ...(!open && { pointerEvents: 'none' }),
      }}
      open={open}
      {...(presence && {
        closeAfterTransition: true,
        slotProps: { backdrop: { transitionDuration: fadeTimes() } },
      })}
      {...props}
    >
      {presence ? (
        <Fade
          in={open}
          appear={false}
          timeout={fadeTimes()}
          onExited={presence.onExited}
        >
          {container}
        </Fade>
      ) : (
        container
      )}
    </Modal>
  )
}

const fadeTimes = () => ({
  enter: 225,
  exit: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 0
    : 160,
})

const ModalPresenceContext = createContext<
  { open: boolean; onExited: () => void } | undefined
>(undefined)

/**
 * A window that is drawn only while it is open, and fades out as it closes: what it showed last
 * stays until it is gone. `children` draws a `ModalWrapper`.
 */
export function ModalPresence({
  open,
  children,
}: {
  open: boolean
  children: () => ReactNode
}) {
  const [isDrawn, setIsDrawn] = useState(open)
  if (open && !isDrawn) setIsDrawn(true)
  const last = useRef<ReactNode>()
  if (open) last.current = children()
  const onExited = useCallback(() => setIsDrawn(false), [])
  const presence = useMemo(() => ({ open, onExited }), [open, onExited])
  if (!isDrawn) {
    if (!open) last.current = undefined
    return null
  }
  return (
    <ModalPresenceContext.Provider value={presence}>
      {last.current}
    </ModalPresenceContext.Provider>
  )
}
