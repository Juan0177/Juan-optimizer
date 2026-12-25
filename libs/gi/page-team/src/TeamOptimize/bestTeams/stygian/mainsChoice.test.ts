// juanlab: three teams for Stygian Onslaught, tests of the on-field characters chosen
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { entry, libraryOf } from '../testTeams'
import { addMain, canSearchMains, defaultMains } from './mainsChoice'

const DPS: Partial<Record<CharacterKey, number>> = {
  HuTao: 70000,
  Chasca: 90000,
  Wanderer: 60000,
  Neuvillette: 95000,
  Arlecchino: 85000,
  Mavuika: 99000,
  Ganyu: 40000,
  TravelerGeo: 30000,
  TravelerPyro: 50000,
}
const library = libraryOf(
  ...(Object.entries(DPS) as [CharacterKey, number][]).flatMap(
    ([main, dps]) => [
      entry([main, 'Bennett', 'Xingqiu', 'Zhongli'], '', { dps: dps / 2 }),
      // (its best team counts, wherever it is)
      entry([main, 'Bennett', 'Yelan', 'Zhongli'], '', { dps }),
    ]
  )
)

describe('defaultMains', () => {
  it('only built characters, the highest DPS of the library first', () => {
    expect(defaultMains(['Wanderer', 'HuTao', 'Chasca'], library)).toEqual([
      'Chasca',
      'HuTao',
      'Wanderer',
    ])
  })

  it('six at most', () => {
    expect(
      defaultMains(
        [
          'Ganyu',
          'HuTao',
          'Chasca',
          'Wanderer',
          'Neuvillette',
          'Arlecchino',
          'Mavuika',
        ],
        library
      )
    ).toEqual([
      'Mavuika',
      'Neuvillette',
      'Chasca',
      'Arlecchino',
      'HuTao',
      'Wanderer',
    ])
  })

  it('one Traveler, the element with the most DPS', () => {
    expect(
      defaultMains(['TravelerGeo', 'Ganyu', 'TravelerPyro'], library)
    ).toEqual(['TravelerPyro', 'Ganyu'])
  })

  it('not one the library has no team for', () => {
    expect(defaultMains(['Bennett', 'HuTao'], library)).toEqual(['HuTao'])
    expect(defaultMains(['HuTao'], {})).toEqual([])
  })
})

describe('canSearchMains', () => {
  const six: CharacterKey[] = [
    'HuTao',
    'Chasca',
    'Wanderer',
    'Neuvillette',
    'Arlecchino',
    'TravelerGeo',
  ]
  it.each([
    [2, false],
    [3, true],
    [6, true],
  ])('%s of them: %s', (n, can) => {
    expect(canSearchMains(six.slice(0, n))).toBe(can)
  })

  it('not 7, nor two elements of the Traveler, nor one twice', () => {
    expect(canSearchMains([...six, 'Ganyu'])).toBe(false)
    expect(canSearchMains(['HuTao', 'TravelerGeo', 'TravelerPyro'])).toBe(false)
    expect(canSearchMains(['HuTao', 'Ganyu', 'HuTao'])).toBe(false)
  })
})

describe('addMain', () => {
  it('at the end; one there already, or a seventh, changes nothing', () => {
    expect(addMain(['HuTao'], 'Ganyu')).toEqual(['HuTao', 'Ganyu'])
    expect(addMain(['HuTao', 'Ganyu'], 'HuTao')).toEqual(['HuTao', 'Ganyu'])
    const full: CharacterKey[] = [
      'HuTao',
      'Chasca',
      'Wanderer',
      'Neuvillette',
      'Arlecchino',
      'TravelerGeo',
    ]
    expect(addMain(full, 'Ganyu')).toEqual(full)
    // (no seventh: it takes the other element's place)
    expect(addMain(full, 'TravelerPyro')).toEqual([
      ...full.slice(0, 5),
      'TravelerPyro',
    ])
  })
})
