import type { ContainerProps, ModalProps } from '@mui/material'
import { Container, Modal, styled } from '@mui/material'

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
  ...props
}: ModalWrapperProps) {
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
      }}
      {...props}
    >
      <ModalContainer
        role="dialog"
        data-open={props.open || undefined}
        aria-modal
        aria-label={label}
        aria-labelledby={labelledBy}
        sx={{ p: { xs: 1 } }}
        {...containerProps}
      >
        {children}
      </ModalContainer>
    </Modal>
  )
}
