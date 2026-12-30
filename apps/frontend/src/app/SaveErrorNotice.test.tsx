import {
  DBCachedStorage,
  type KVBackend,
} from '@genshin-optimizer/common/database'
import { reportProblem } from '@genshin-optimizer/gi/usage'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SaveErrorNotice } from './SaveErrorNotice'

const app = vi.hoisted(() => ({ storage: undefined as unknown }))
vi.mock('@genshin-optimizer/common/database', async (original) => ({
  ...(await original<object>()),
  getAppStorage: () => app.storage,
}))
vi.mock('@genshin-optimizer/gi/usage', () => ({ reportProblem: vi.fn() }))
vi.mock('@genshin-optimizer/gi/ui', () => ({
  Toast: ({ open, message }: { open: boolean; message: React.ReactNode }) =>
    open ? <div role="alert">{message}</div> : null,
}))

const FULL = new DOMException(
  'Connection is closing because of: IO error: 000003.log: FILE_ERROR_NO_SPACE',
  'UnknownError'
)
const CLOSED = new DOMException(
  'Internal error opening backing store for indexedDB.open.',
  'UnknownError'
)
let failure: unknown
let storage: DBCachedStorage

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(reportProblem).mockClear()
  failure = undefined
  const backend: KVBackend = {
    write: () => (failure ? Promise.reject(failure) : Promise.resolve()),
  }
  storage = new DBCachedStorage([], backend)
  app.storage = storage
  render(<SaveErrorNotice />)
})
afterEach(() => vi.useRealTimers())

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const said = () => screen.queryByRole('alert')?.textContent ?? ''

it('says that the device is full, also once the browser gives other errors, until a save works', async () => {
  failure = FULL
  storage.set('a', 1)
  await pass(10)
  expect(said()).toContain('out of space')
  failure = CLOSED
  await pass(8000)
  expect(storage.error).toBe(CLOSED)
  expect(said()).toContain('out of space')
  expect(vi.mocked(reportProblem).mock.calls).toEqual([
    [
      'storage',
      expect.objectContaining({ message: 'The device is out of space' }),
    ],
  ])

  failure = undefined
  await pass(40000)
  expect(said()).toBe('')
  expect(storage.unsaved).toBe(false)

  failure = CLOSED
  storage.set('a', 2)
  await pass(10)
  expect(said()).toContain('retrying')
  expect(reportProblem).toHaveBeenLastCalledWith('storage', CLOSED)
})

it.each([
  [
    'QuotaExceededError',
    'The current transaction exceeded its quota limitations.',
  ],
  [
    'UnknownError',
    'Encountered full disk while opening backing store for indexedDB.open.',
  ],
  ['UnknownError', 'database or disk is full'],
])('reads %s: %s as a full device', async (name, message) => {
  failure = new DOMException(message, name)
  storage.set('a', 1)
  await pass(10)
  expect(said()).toContain('out of space')
})

it('reads a full device from an error of another window too', async () => {
  failure = { name: 'QuotaExceededError', message: '' }
  storage.set('a', 1)
  await pass(10)
  expect(said()).toContain('out of space')
})
