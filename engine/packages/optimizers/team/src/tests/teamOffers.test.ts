/** What each member could hold and wear beside the team as it stands */
import { beforeEach, describe, expect, it } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { searchParts } from './searchParts'
import { smallTeam } from './smallTeam'

beforeEach(() => clearTeamOptSolveMemo())

describe('what a member could hold and wear', () => {
  it('is at least what it has', () => {
    const lost: string[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const small = smallTeam(seed, { spare: 12 })
      const { whole } = small
      const { createStand, offers } = searchParts(small)
      const found = whole.climb(whole.scoreOf(whole.from, whole.armsNow))
      const stand = createStand(found)
      for (const m of whole.own.keys()) {
        const { home } = offers.optionsOf(stand, m)
        const off = home!.worth / stand.damage - 1
        if (off < -1e-9) lost.push(`${seed}|${m}: ${off}`)
      }
    }
    expect(lost).toEqual([])
  }, 60_000)
})
