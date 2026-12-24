import type { KqmSets } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import {
  swappedSlots,
  withFoundBuild,
  withShownBuild,
  withShownTotal,
} from './TeamOptInspector'

const row = (total: number, sets: KqmSets) => ({ total, sets })

describe('the set rankings of a member', () => {
  const fourPieces = [
    row(319.81, { TenacityOfTheMillelith: 4 }),
    row(318.9, { DeepwoodMemories: 4 }),
    row(306.92, { GildedDreams: 4 }),
  ]
  it('rank the build found first when it beats every 4 pieces (2+2)', () => {
    const found = row(343.08, { GildedDreams: 2, TenacityOfTheMillelith: 2 })
    const list = withFoundBuild(fourPieces, found)
    expect(list[0]).toBe(found)
    expect(list.slice(1)).toEqual(fourPieces)
  })
  it('place it by its damage when a 4-piece row is better (a picked weapon)', () => {
    const found = row(318.95, { GildedDreams: 2 })
    expect(withFoundBuild(fourPieces, found).map((r) => r.total)).toEqual([
      319.81, 318.95, 318.9, 306.92,
    ])
  })
  it('list a 4-piece build found once, in place of its set’s row: with its own figure, not the row’s estimate', () => {
    const found = row(318.2, { TenacityOfTheMillelith: 4 })
    const list = withFoundBuild(fourPieces, found)
    expect(list).toEqual([fourPieces[1], found, fourPieces[2]])
    expect(list[1]).toBe(found)
  })
  it('list a 2+2 build found in place of the row of its pair', () => {
    const pair = row(340, { GildedDreams: 2, TenacityOfTheMillelith: 2 })
    const found = row(321.5, { TenacityOfTheMillelith: 2, GildedDreams: 2 })
    expect(withFoundBuild([pair, ...fourPieces], found)).toEqual([
      found,
      ...fourPieces,
    ])
  })
  it('add a build without any set bonus (mixed pieces)', () => {
    const found = row(330, {})
    expect(withFoundBuild(fourPieces, found)[0]).toBe(found)
  })
  it('keep the rankings as they are with no build found yet', () => {
    expect(withFoundBuild(fourPieces, undefined)).toEqual(fourPieces)
    expect(withFoundBuild([], undefined)).toEqual([])
  })
  it('sort rows that came in out of order', () => {
    expect(
      withFoundBuild([fourPieces[2], fourPieces[0]], undefined).map(
        (r) => r.total
      )
    ).toEqual([319.81, 306.92])
  })
})

describe('the weapon rankings of a member, with a weapon picked', () => {
  // (the reported case: the run ranked Flute of Ezpitzal 0.18% under Wolf-Fang; picked, the team
  // played with its own gear beat it)
  const weapon = (key: string, total: number) => ({ key, total })
  const rows = [
    weapon('WolfFang', 110_606),
    weapon('FluteOfEzpitzal', 110_406),
    weapon('ExaiphanesBlade', 110_236),
    weapon('Azurelight', 110_144),
  ]
  const flute = ({ key }: { key: string }) => key === 'FluteOfEzpitzal'
  it('show the picked row with the team’s own figure and rank it by it', () => {
    const list = withShownTotal(rows, flute, 111_028)
    expect(list.map((r) => r.key)).toEqual([
      'FluteOfEzpitzal',
      'WolfFang',
      'ExaiphanesBlade',
      'Azurelight',
    ])
    expect(list[0].total).toBe(111_028)
    expect(list[1]).toBe(rows[0])
  })
  it('move it under a row it was ranked over when its own figure is lower', () => {
    const list = withShownTotal(rows, flute, 110_200)
    expect(list.map((r) => [r.key, r.total])).toEqual([
      ['WolfFang', 110_606],
      ['ExaiphanesBlade', 110_236],
      ['FluteOfEzpitzal', 110_200],
      ['Azurelight', 110_144],
    ])
  })
  it('keep the estimates while the pick’s figures are not known', () => {
    expect(withShownTotal(rows, flute, undefined)).toEqual(rows)
  })
})

describe('the builds in the sets shown', () => {
  const pieces = (goblet: string, circlet = 'c1') => ({
    flower: 'f1',
    plume: 'p1',
    sands: 's1',
    goblet,
    circlet,
  })
  const build = (total: number, goblet: string, circlet?: string) => ({
    total,
    option: { artifactIds: pieces(goblet, circlet) },
  })
  const rows = [build(355, 'g1'), build(350, 'g2'), build(341, 'g1', 'c2')]
  it('name the slots another piece is in', () => {
    expect(swappedSlots(pieces('g2', 'c2'), pieces('g1'))).toEqual([
      'goblet',
      'circlet',
    ])
    expect(swappedSlots(pieces('g1'), pieces('g1'))).toEqual([])
    expect(swappedSlots(pieces('g1'), undefined)).toHaveLength(5)
  })
  it('list the build shown once, with the team’s own figure', () => {
    const list = withShownBuild(rows, build(349, 'g1'))
    expect(list.map((r) => [r.total, r.option.artifactIds.goblet])).toEqual([
      [350, 'g2'],
      [349, 'g1'],
      [341, 'g1'],
    ])
  })
  it('add the build shown where it is not one of the best', () => {
    const shown = build(300, 'g9')
    expect(withShownBuild(rows, shown)).toEqual([...rows, shown])
  })
  it('stay as they are with no build shown yet', () => {
    expect(withShownBuild(rows, undefined)).toEqual(rows)
    expect(withShownBuild([], undefined)).toEqual([])
  })
})
