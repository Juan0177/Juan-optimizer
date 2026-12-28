/** What changes of several members come to together, told from what each does alone */
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { createSums } from '../teamSums'
import { searchParts } from './searchParts'
import { members, smallTeam } from './smallTeam'

beforeEach(() => clearTeamOptSolveMemo())

describe('the weapons of two members at once', () => {
  it('ask for the Energy Recharge that both together leave to have', () => {
    const energyCalculator = defaultEnergyCalculator(members, 21, 'Flins')
    for (const member of Object.values(energyCalculator.members))
      member!.burstEvery = 2
    energyCalculator.members.Ineffa!.favoniusProcs = 4
    // (one gives up its Favonius weapon, the other takes one that gives itself Energy)
    const { choices, whole } = smallTeam(3, {
      weapons: ['PrototypeAmber', 'DragonsBane'],
      settings: { energySource: 'calculator', energyCalculator },
    })
    const { armsNow, armsOf, from: team } = whole
    expect(whole.scoreOf(team, armsNow).miss).toBe(0)
    // (no other pieces than those each wears)
    const own = whole.own.map((member, m) => ({
      ...member,
      slots: team[m].map((i) => [i]),
    }))
    const { createStand, easings, offers } = searchParts({
      choices,
      whole: { ...whole, own },
    })
    const stand = createStand({ arms: armsNow, team })
    const options = own.map((_, m) => ({
      ...offers.optionsOf(stand, m),
      plans: [],
      pairs: [],
    }))
    const { changes, sumTogether } = createSums(stand, options, easings, offers)
    let missed = 0
    for (const [i, one] of changes.entries())
      for (const [j, other] of changes.entries()) {
        if (one.m >= other.m) continue
        const arms = armsOf(
          armsNow.kinds.map((kind, m) =>
            m === one.m ? one.kind! : m === other.m ? other.kind! : kind
          )
        )!
        // (in shares of what each asks for as the team stands)
        const short = arms.needs.reduce(
          (sum, need, r) =>
            sum +
            (whole.scoreOf(team, { ...arms, needs: [need] }).miss *
              need.scale) /
              armsNow.needs[r].scale,
          0
        )
        if (short) missed++
        expect(Math.abs(sumTogether([i, j]).short - short)).toBeLessThan(0.01)
      }
    expect(missed).toBeGreaterThan(3)
  })
})
