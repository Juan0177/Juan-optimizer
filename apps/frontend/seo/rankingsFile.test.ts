import { describe, expect, it } from 'vitest'
import { packRankings, type Rankings, unpackRankings } from './rankingsFile.mts'

const weapon = (
  rank: number,
  name: string,
  percentOfBest: number,
  more = {}
) => ({
  rank,
  weapon: name,
  refinement: 1,
  rarity: 5,
  from: 'limited banner',
  sets: '4 Emblem of Severed Fate',
  percentOfBest,
  ...more,
})
const sets = (name: string, percentOfBest: number, more = {}) => ({
  sets: name,
  mainStats: 'ER, Electro, CRIT',
  percentOfBest,
  ...more,
})
const rankings: Rankings = {
  'Bennett/Raiden Shogun': {
    'Raiden Shogun': {
      weapons: [
        weapon(1, 'Engulfing Lightning', 100),
        weapon(2, 'The Catch', 91.5, {
          refinement: 5,
          rarity: 4,
          from: 'fishing',
          missesEnergyNeeds: true,
        }),
      ],
      sets: [
        sets('4 Emblem of Severed Fate', 100),
        sets('2 Emblem + 2 ATK', 89.2, { missesEnergyNeeds: true }),
      ],
    },
    Bennett: {
      weapons: [weapon(1, 'Engulfing Lightning', 100)],
      sets: [],
    },
  },
}

describe('the file with all weapons and sets', () => {
  it('has each name once, and everything else as it was', () => {
    const file = packRankings(rankings)
    expect(file.weapons).toHaveLength(2)
    expect(file.sets).toHaveLength(2)
    expect(file.mainStats).toHaveLength(1)
    expect(unpackRankings(JSON.parse(JSON.stringify(file)))).toEqual(rankings)
  })
})
