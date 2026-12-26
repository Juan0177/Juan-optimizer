import {
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
} from '@genshin-optimizer/engine/optimizers/team'
import { describe, expect, it } from 'vitest'
import type { RunFailure } from './runFailure'
import { mainFailure, runFailureOf } from './runFailure'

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
