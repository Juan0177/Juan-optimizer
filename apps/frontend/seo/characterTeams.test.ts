// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { bestBuild } from './characterTeams.mts'
import type { Team, Teams } from './teams.mts'

const NAME = 'Yumemizuki Mizuki'
/** A team where these sets do this much (%) of the best, and the one worn in it */
const team = (dps: number, wears: string, bestSets: Record<string, number>) =>
  ({
    dps,
    mainDps: NAME,
    members: [
      {
        character: NAME,
        sharePercent: 60,
        constellation: 0,
        sets: { [wears]: 4 },
        bestWeapons: [{ weapon: 'The Widsith', from: 'standard wishes' }],
        bestSets: Object.entries(bestSets).map(([set, percentOfBest]) => ({
          sets: `4 ${set}`,
          percentOfBest,
        })),
      },
    ],
  }) as unknown as Team
const shownSets = (...teams: Team[]) =>
  bestBuild(NAME, {
    teams,
    upgrades: { [NAME]: { dps: { free: [100] } } },
  } as unknown as Teams)?.sets.sets

describe('the sets a page shows first', () => {
  const others = [
    team(90, 'Viridescent Venerer', { 'Viridescent Venerer': 100 }),
    team(80, 'Viridescent Venerer', { 'Viridescent Venerer': 100 }),
  ]

  it('are those most of the teams wear, where others do as much', () => {
    const tie = { 'Blizzard Strayer': 100, 'Viridescent Venerer': 99.5 }
    expect(shownSets(team(100, 'Gilded Dreams', tie), ...others)).toBe(
      '4 Viridescent Venerer'
    )
  })

  it('are the best ones where the others do less', () => {
    const better = { 'Blizzard Strayer': 100, 'Viridescent Venerer': 99.4 }
    expect(shownSets(team(100, 'Gilded Dreams', better), ...others)).toBe(
      '4 Blizzard Strayer'
    )
  })
})
