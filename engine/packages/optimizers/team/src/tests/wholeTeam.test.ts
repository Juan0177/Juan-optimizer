/** The team as one function of everyone's weapon and artifacts, against its own calculation */
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { NONE } from '../wholeTeam'
import { everyArms, everyTeam, smallTeam, statFilter } from './smallTeam'

const near = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))

beforeEach(() => clearTeamOptSolveMemo())

describe('the whole team as one function of its weapons and pieces', () => {
  it('scores any choice of them as the team’s own calculation does', () => {
    const small = smallTeam(1, {
      weapons: ['StaffOfHoma', 'TheWidsith'],
      configs: { Ineffa: { statFilters: statFilter('enerRech_', 160) } },
    })
    const { setup, stateOf, whole } = small
    const arms = everyArms(small)
    // (three of the polearms on two members, two of the catalysts on one)
    expect(arms.length).toBe(12)
    let at = 0
    let met = 0
    let missed = 0
    for (const team of everyTeam(whole)) {
      if (at++ % 311) continue
      const found = whole.scoreOf(team, arms[((at / 311) % arms.length) | 0])
      const own = setup.settledIn(stateOf(found))!
      near(found.value, own.total)
      expect(found.miss > 0).toBe(!!own.unmet.Ineffa?.length)
      if (found.miss) missed++
      else met++
    }
    expect(met).toBeGreaterThan(0)
    expect(missed).toBeGreaterThan(0)
  })

  it('counts the Energy of each copy of a weapon that two hold', () => {
    const weapons = ['FavoniusLance'] as const
    const isLance = ({ key }: ICachedWeapon) => key === 'FavoniusLance'
    // (each database gives the same names)
    const lances = smallTeam(1, { weapons }).database.weapons.values.filter(
      isLance
    )
    expect(lances.length).toBe(2)
    const { choices, whole } = smallTeam(1, {
      weapons,
      configs: { Sucrose: { statFilters: statFilter('enerRech_', 200) } },
      settings: {
        weaponEnergy: Object.fromEntries(
          lances.map(({ id }) => [id, { Sucrose: 20 }])
        ),
      },
    })
    const lance = choices.weapons.findIndex(isLance)
    const [spear, , catalyst] = whole.armsNow.kinds
    const asks = (kinds: readonly number[]) =>
      whole.armsOf(kinds)!.needs.map(({ min }) => min)
    near(asks([spear, lance, catalyst])[0], 1.8)
    near(asks([lance, lance, catalyst])[0], 1.6)
  })

  it('climbs to a team at least as good, each piece worn once', () => {
    for (const seed of [1, 2, 3]) {
      const { whole } = smallTeam(seed, {
        spare: 2,
        weapons: ['StaffOfHoma', 'TheWidsith'],
      })
      const start = whole.scoreOf(whole.from, whole.armsNow)
      const found = whole.climb(start)
      expect(found.value).toBeGreaterThan(start.value)
      near(found.value, whole.scoreOf(found.team, found.arms).value)
      const worn = found.team.flat()
      expect(worn).not.toContain(NONE)
      expect(new Set(worn).size).toBe(worn.length)
      near(
        whole.climb(found).value,
        Math.max(found.value, whole.climb(found).value)
      )
    }
  })

  it('climbs from a team without artifacts to full builds', () => {
    const { whole } = smallTeam(4, { spare: 2 })
    const bare = whole.from.map((build) => build.map(() => NONE))
    const found = whole.climb({ team: bare, arms: whole.armsNow })
    expect(found.team.flat()).not.toContain(NONE)
    expect(found.team.every((_, m) => whole.isDressed(found.team, m))).toBe(
      true
    )
  })
})
