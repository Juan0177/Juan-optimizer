import { describe, expect, it } from 'vitest'
import { newestNotes, type Release } from './types'

const release = (version: string, notes: Partial<Release>): Release => ({
  version,
  date: '2026-01-01',
  ...notes,
})

describe('newestNotes', () => {
  it('fills up a small release with the one before it', () => {
    expect(
      newestNotes([
        release('3', { fixed: ['f3'] }),
        release('2', { new: ['n2'], improved: ['i2'], fixed: ['f2', 'g2'] }),
        release('1', { new: ['n1'] }),
      ])
    ).toMatchObject([
      { version: '3', notes: ['f3'], more: 0 },
      { version: '2', notes: ['n2', 'i2'], more: 2 },
    ])
  })

  it('leaves out releases without notes, and stops at the last one', () => {
    expect(
      newestNotes([
        release('3', {}),
        release('2', { new: ['n2'], improved: [] }),
        release('1', { improved: ['i1'] }),
      ])
    ).toMatchObject([
      { version: '2', notes: ['n2'], more: 0 },
      { version: '1', notes: ['i1'], more: 0 },
    ])
  })

  it('shows a large release alone', () => {
    const [first, ...others] = newestNotes([
      release('2', { new: ['a', 'b', 'c', 'd'] }),
      release('1', { new: ['e'] }),
    ])
    expect(first).toMatchObject({ notes: ['a', 'b', 'c'], more: 1 })
    expect(others).toEqual([])
  })
})
