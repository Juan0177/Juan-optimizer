import { describe, expect, it } from 'vitest'
import { newestNotes, noteParts, type Release } from './types'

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

  describe('with a big release', () => {
    const big = release('2', {
      title: 'Big',
      new: ['a', 'b', 'c', 'd', 'e', 'f'],
      fixed: ['g'],
    })
    const old = release('1', { new: ['z'] })

    it('shows more of its notes', () => {
      expect(newestNotes([big, old])).toEqual([
        {
          version: '2',
          date: '2026-01-01',
          title: 'Big',
          notes: ['a', 'b', 'c', 'd', 'e', 'f'],
          more: 1,
        },
      ])
    })

    it('keeps it below the newer ones, however many there are', () => {
      const small = ['2.4', '2.3', '2.2', '2.1'].map((version) =>
        release(version, { fixed: [`${version} a`, `${version} b`] })
      )
      expect(newestNotes([...small, big, old])).toMatchObject([
        { version: '2.4', notes: ['2.4 a', '2.4 b'], more: 0 },
        { version: '2.3', notes: ['2.3 a'], more: 1 },
        { version: '2', notes: { length: 6 }, more: 1 },
      ])
    })

    it('lets it go after a month', () => {
      const later = (date: string) =>
        newestNotes([{ ...release('3', { fixed: ['x'] }), date }, big, old])
      expect(later('2026-01-31')).toMatchObject([
        { version: '3' },
        { version: '2', notes: { length: 6 } },
      ])
      expect(later('2026-02-01')).toMatchObject([
        { version: '3' },
        { version: '2', title: undefined, notes: ['a', 'b'], more: 5 },
      ])
    })
  })
})

it('reads a note that starts with its subject in bold', () => {
  expect(noteParts('**Team optimize.** Finds better teams.')).toEqual({
    subject: 'Team optimize.',
    text: 'Finds better teams.',
  })
  expect(noteParts('Finds **better** teams.')).toEqual({
    text: 'Finds **better** teams.',
  })
})
