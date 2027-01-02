import { describe, expect, it } from 'vitest'
import type { RankedSet, RankedWeapon } from './facts'
import { numbersText, unpackNumbers, withBest } from './numbersFile.mts'
import type { TeamMember, Teams } from './teams.mts'

const weapon = (
  rank: number,
  more: Partial<RankedWeapon> = {}
): RankedWeapon => ({
  rank,
  weapon: `Weapon ${rank}`,
  refinement: 1,
  rarity: 5,
  from: 'limited banner',
  sets: '4 Emblem of Severed Fate',
  percentOfBest: 101 - rank,
  ...more,
})
const sets = (name: string, percentOfBest: number): RankedSet => ({
  sets: name,
  mainStats: 'ER, Electro, CRIT',
  percentOfBest,
})
const member = (
  character: string,
  weapons: RankedWeapon[],
  artifacts: RankedSet[]
) =>
  withBest({ character, dps: 1000, setsWith: 'Weapon 1' } as TeamMember, {
    weapons,
    sets: artifacts,
  })

const limited = Array.from({ length: 10 }, (_, i) => weapon(i + 1))
const numbers: Teams = {
  generated: '2027-01-02',
  version: '2.21.0',
  game: '7.3',
  teams: [
    {
      dps: 58951,
      members: [
        member(
          'Raiden Shogun',
          [
            ...limited,
            weapon(11, {
              refinement: 5,
              rarity: 4,
              from: 'fishing',
              missesEnergyNeeds: true,
            }),
          ],
          [sets('4 Emblem of Severed Fate', 100), sets('2 Emblem + 2 ATK', 89)]
        ),
        member('Bennett', [weapon(1)], [sets('4 Noblesse Oblige', 100)]),
      ],
    } as Teams['teams'][number],
  ],
  upgrades: {},
}
const written = JSON.parse(numbersText(numbers))

describe('the file with the numbers of a fight', () => {
  it('has each name once, and everything as it was', () => {
    expect(written.weapons).toHaveLength(11)
    expect(written.sets).toHaveLength(3)
    expect(written.mainStats).toHaveLength(1)
    expect(unpackNumbers(written)).toEqual(numbers)
  })

  it('leaves out the best ones, which are in the ranking', () => {
    expect(written.teams[0].members[0]).not.toHaveProperty('bestWeapons')
    const [{ bestWeapons }] = unpackNumbers(written).teams[0]!.members
    // (the first ones, and the best anyone can get)
    expect(bestWeapons.map(({ rank }) => rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 11,
    ])
  })
})
