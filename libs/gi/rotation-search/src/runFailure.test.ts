import {
  TeamOptCancelled,
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
  TeamOptWorkerUnavailable,
} from '@genshin-optimizer/engine/optimizers/team'
import { describe, expect, it, vi } from 'vitest'
import type { RunFailure } from './runFailure'
import {
  loggedFailure,
  mainFailure,
  needsWorker,
  runFailureOf,
} from './runFailure'

const why = (error: unknown) => {
  const failure = runFailureOf(error)
  return failure.type === 'broken' ? failure.why : failure.type
}

describe('what stopped a run', () => {
  it('a reason a run gives itself stays as it is, its figures too', () => {
    const slots = {
      Furina: [{ slotKey: 'sands' as const, levelLow: 20, levelHigh: 20 }],
    }
    const pool = {
      worn: 3,
      level: 0,
      mainStat: 0,
      excluded: 0,
      several: 0,
      waysOut: [{ everyone: true as const }],
    }
    expect(runFailureOf(new TeamOptSlotsUnfilled(slots, pool))).toEqual({
      type: 'slots',
      slots,
      pool,
    })
    expect(runFailureOf(new TeamOptSettingsError('Select a weapon.'))).toEqual({
      type: 'settings',
      message: 'Select a weapon.',
    })
  })

  it('tells a file that did not load and full memory from an error of ours', () => {
    // (what Chrome, Firefox and Safari say)
    for (const message of [
      'Failed to fetch dynamically imported module: https://a.b/c.js',
      'error loading dynamically imported module: https://a.b/c.js',
      'Importing a module script failed.',
      'NetworkError when attempting to fetch resource.',
      'Load failed',
      'The KQM rotation worker could not load.',
      'The optimizer worker did not start',
    ])
      expect([message, why(new Error(message))]).toEqual([message, 'load'])
    expect(why({ message: '' })).toBe('load')
    for (const message of [
      'Out of memory',
      'Array buffer allocation failed',
      'WebAssembly.Memory(): could not allocate memory',
      'Invalid array buffer length',
    ])
      expect([message, why(new RangeError(message))]).toEqual([
        message,
        'memory',
      ])
    expect(runFailureOf(new Error('Uncaught TypeError: x is null'))).toEqual({
      type: 'broken',
      why: 'other',
      detail: 'x is null',
    })
    expect(why('a text')).toBe('other')
  })

  it('a rotation with nothing to play in it is no error of ours', () => {
    expect(
      runFailureOf(new Error('The written rotation has no actions to play.'))
    ).toEqual({ type: 'unplayable', isWritten: true })
  })

  it('of several tries, what stops any of them first says most', () => {
    const sets: RunFailure = { type: 'sets', characterKeys: ['Furina'] }
    const er = (min: number): RunFailure => ({
      type: 'requirements',
      shortfalls: { Furina: [{ path: ['total', 'enerRech_'], value: 1, min }] },
    })
    const crash = runFailureOf(new Error('x'))
    expect(mainFailure([crash, er(3), sets, er(2)])).toBe(sets)
    expect(mainFailure([er(3), crash, er(2)])).toEqual(er(2))
    expect(mainFailure([crash])).toBe(crash)
    expect(mainFailure([])).toBeUndefined()
  })
})

describe('the log, which the error counts read', () => {
  it('gets what broke by itself only', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broke = new Error('x is null')
    expect(loggedFailure(broke)).toEqual(runFailureOf(broke))
    expect(log.mock.calls).toEqual([[broke]])
    loggedFailure(new TeamOptCancelled())
    loggedFailure(new TeamOptSettingsError('Select a weapon.'))
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('…and after one for which there was too little memory the next runs take less', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const kept = vi.fn()
    vi.stubGlobal('localStorage', { setItem: kept })
    loggedFailure(new Error('x is null'))
    expect(kept).not.toHaveBeenCalled()
    loggedFailure(new Error('out of memory'))
    expect(kept).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('gets why a run goes on without its worker; any other error ends it', () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const missing = new TeamOptWorkerUnavailable('Not here')
    needsWorker(missing)
    expect(log.mock.calls).toEqual([[expect.any(String), missing]])
    expect(() => needsWorker(missing, true)).toThrow(missing)
    const broke = new Error('x is null')
    expect(() => needsWorker(broke)).toThrow(broke)
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })
})
