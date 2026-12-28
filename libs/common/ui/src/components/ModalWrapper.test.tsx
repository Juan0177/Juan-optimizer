// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ModalPresence, ModalWrapper } from './ModalWrapper'

const Window = ({ says, onClose }: { says: string; onClose?: () => void }) => (
  <ModalWrapper open onClose={onClose}>
    <p>{says}</p>
  </ModalWrapper>
)

it('keeps what a window showed last until it has faded out', async () => {
  const draw = (open: boolean, says: string) => (
    <ModalPresence open={open}>{() => <Window says={says} />}</ModalPresence>
  )
  const { rerender } = render(draw(false, 'nothing'))
  expect(screen.queryByRole('dialog')).toBeNull()
  rerender(draw(true, 'first'))
  expect(screen.getByText('first')).toBeTruthy()
  rerender(draw(true, 'last'))
  rerender(draw(false, 'gone'))
  expect(screen.getByText('last')).toBeTruthy()
  expect(screen.queryByText('gone')).toBeNull()
  await waitFor(() => expect(screen.queryByText('last')).toBeNull())
  rerender(draw(true, 'again'))
  expect(screen.getByText('again')).toBeTruthy()
})

it('is a plain window without it', () => {
  const { rerender } = render(<Window says="here" />)
  expect(screen.getByRole('dialog').hasAttribute('data-open')).toBe(true)
  rerender(
    <ModalWrapper open={false}>
      <p>here</p>
    </ModalWrapper>
  )
  expect(screen.queryByRole('dialog')).toBeNull()
})
