/** Which changes of several members are tried, and what each promises */
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { createCombos } from '../teamCombos'
import { MISS_PRICE } from '../teamStand'
import { createSums } from '../teamSums'
import { searchParts } from './searchParts'
import { members, smallTeam } from './smallTeam'

beforeEach(() => clearTeamOptSolveMemo())

describe('a change of one member alone', () => {
  it('is held back only where the team was settled with it: not where its teammates answer to it', () => {
    const energyCalculator = defaultEnergyCalculator(members, 21, 'Flins')
    for (const member of Object.values(energyCalculator.members))
      member!.favoniusProcs = 3
    let [held, free] = [0, 0]
    for (let seed = 1; seed <= 6; seed++) {
      const small = smallTeam(seed, {
        spare: 1,
        weapons: ['StaffOfHoma', 'TheWidsith', 'FavoniusCodex', 'DragonsBane'],
        settings: { energySource: 'calculator', energyCalculator },
      })
      const { choices, whole } = small
      const { createStand, easings, offers } = searchParts(small)
      const stand = createStand(
        whole.climb(whole.scoreOf(whole.from, whole.armsNow))
      )
      // (weapons only: few enough for each alone to be among those told)
      const options = whole.own.map((_, m) => ({
        ...offers.optionsOf(stand, m),
        plans: [],
        pairs: [],
      }))
      const { alone, changes, reliefAlone } = createSums(
        stand,
        options,
        easings,
        offers
      )
      const combos = createCombos(stand, options, easings, offers, {
        copiesOf: (kind) => choices.copies[kind].length,
        leftFor: choices.leftFor,
      })
      for (let next = combos.next(); next; next = combos.next()) {
        const [{ kind, m }, ...more] = next.changes
        if (more.length) continue
        const i = changes.findIndex((one) => one.m === m && one.kind === kind)
        const { short, value } = alone[i]
        const back = (value - next.expected) / stand.damage - MISS_PRICE * short
        const answer = Math.abs(reliefAlone[i]) / stand.damage
        if (answer > 0.01) {
          free++
          expect(back).toBeCloseTo(0, 9)
        } else if (!answer) {
          held++
          expect(back).toBeCloseTo(0.01, 9)
        }
      }
    }
    expect(held).toBeGreaterThan(5)
    expect(free).toBeGreaterThan(5)
  })
})

describe('what a combination led to', () => {
  it('says nothing new of the others where it did as told, however long the rotation takes', () => {
    const small = smallTeam(3, { spare: 1 })
    const { choices, whole } = small
    const { createStand, easings, offers } = searchParts(small)
    const { team } = whole.climb(whole.scoreOf(whole.from, whole.armsNow))
    const arms = { ...whole.armsNow, scale: 1.5 }
    const stand = createStand({ arms, team })
    const options = whole.own.map((_, m) => ({
      ...offers.optionsOf(stand, m),
      kinds: [],
      pairs: [],
    }))
    const combos = createCombos(stand, options, easings, offers, {
      copiesOf: (kind) => choices.copies[kind].length,
      leftFor: choices.leftFor,
    })
    const expected: number[] = []
    for (let next = combos.next(); next; next = combos.next()) {
      expected.push(next.expected / stand.damage)
      const value = next.expected * arms.scale
      next.gave({ arms, team, value, miss: 0 })
    }
    expect(expected.length).toBeGreaterThan(5)
    for (const [i, share] of expected.slice(1).entries())
      expect(share).toBeLessThan(expected[i] + 0.01)
  })
})
