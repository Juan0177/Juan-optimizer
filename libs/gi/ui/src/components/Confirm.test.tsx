// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { askConfirm, ConfirmHost } from './Confirm'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_: string, text: string) => text }),
}))
afterEach(cleanup)

const ask = (title: string) => {
  let answer!: Promise<boolean>
  act(() => {
    answer = askConfirm({ title, action: 'Delete', danger: true })
  })
  return answer
}
const button = (name: string) => screen.getByRole('button', { name })

it('asks once at a time, and tells what was answered', async () => {
  render(<ConfirmHost />)
  expect(screen.queryByRole('dialog')).toBeNull()

  const first = ask('Delete 3 artifacts?')
  expect(
    screen.getByRole('dialog', { name: 'Delete 3 artifacts?' })
  ).toBeTruthy()
  fireEvent.click(button('Delete'))
  expect(await first).toBe(true)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  const second = ask('Delete the database?')
  fireEvent.click(button('Cancel'))
  expect(await second).toBe(false)

  const third = ask('Delete the team?')
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(await third).toBe(false)

  // (a second question takes the place of one left open, which is then a no)
  const left = ask('Left open?')
  const next = ask('And this one?')
  expect(await left).toBe(false)
  expect(screen.getByRole('dialog', { name: 'And this one?' })).toBeTruthy()
  fireEvent.click(button('Delete'))
  expect(await next).toBe(true)
})
