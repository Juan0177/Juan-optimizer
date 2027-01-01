import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { openInBrowser } from '../browser'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

const ends =
  (...event: [string, unknown]) =>
  () => {
    const opened = Object.assign(new EventEmitter(), { unref: () => {} })
    setTimeout(() => opened.emit(...event))
    return opened as unknown as ReturnType<typeof spawn>
  }
const refused = () => {
  throw Object.assign(new Error('Restricted'), { code: 'ERR_ACCESS_DENIED' })
}

it.each([
  ['opens', ends('exit', 0), true],
  ['fails', ends('exit', 3), false],
  ['is missing', ends('error', new Error('ENOENT')), false],
  ['may not be started', refused, false],
])('a browser that %s', async (_, started, isOpened) => {
  vi.mocked(spawn).mockImplementation(started)
  expect(await openInBrowser('https://example.com')).toBe(isOpened)
})
