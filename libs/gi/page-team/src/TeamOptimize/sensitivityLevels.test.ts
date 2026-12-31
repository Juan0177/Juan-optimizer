import { describe, expect, it } from 'vitest'
import { levelsFor, standardsFor } from './TeamSensitivity'

describe('the levels What raises team damage offers', () => {
  it('offers level 90 while a member is below it', () => {
    expect(levelsFor(false, [80, 90, 90, 90])).toEqual([80, 90, 95, 100])
    expect(levelsFor(false, [70, 80, 80, 80])).toEqual([80, 90, 95, 100])
  })

  it('leaves it out when every member is at level 90 or above', () => {
    expect(levelsFor(false, [90, 90, 90, 90])).toEqual([80, 95, 100])
    expect(levelsFor(false, [90, 95, 100, 90])).toEqual([80, 95, 100])
  })

  it('offers KQM only the levels above its builds’ 90', () => {
    expect(levelsFor(true, [80, 80, 80, 80])).toEqual([95, 100])
  })

  it('offers KQM the levels above its lowest member’s', () => {
    expect(levelsFor(true, [90, 100, 100, 95])).toEqual([95, 100])
    expect(levelsFor(true, [95, 100, 95, 95])).toEqual([100])
    expect(levelsFor(true, [100, 100, 100, 100])).toEqual([])
  })
})

describe('the artifact standards What raises team damage offers KQM', () => {
  const offered = (...standards: Parameters<typeof standardsFor>[0]) =>
    standardsFor(standards).map(({ standard, each, all }) =>
      [standard, each.join(''), all.join('')].join(' ')
    )

  it('those above KQM Standard, for everyone', () => {
    expect(offered(undefined, 'kqms', undefined, 'kqms')).toEqual([
      'good 0123 0123',
      'great 0123 0123',
      'top 0123 0123',
      'perfect 0123 0123',
    ])
  })

  it('from the lowest member’s up, for the members below each', () => {
    expect(offered('great', undefined, 'casual', 'perfect')).toEqual([
      'kqms 2 2',
      'good 12 12',
      'great 12 12',
      'top 012 012',
      'perfect 012 012',
    ])
    expect(offered('good', 'top')).toEqual([
      'great 0 0',
      'top 0 0',
      'perfect 01 01',
    ])
  })

  it('for Custom artifacts every one from Good up, never with the others at once', () => {
    expect(offered(28, 'great', 'good')).toEqual([
      'good 0 ',
      'great 02 2',
      'top 012 12',
      'perfect 012 12',
    ])
    expect(offered(40, { subs: { critRate_: 12 } })).toEqual([
      'good 01 ',
      'great 01 ',
      'top 01 ',
      'perfect 01 ',
    ])
  })

  it('none for a team of Perfect artifacts', () => {
    expect(offered('perfect', 'perfect')).toEqual([])
  })
})
