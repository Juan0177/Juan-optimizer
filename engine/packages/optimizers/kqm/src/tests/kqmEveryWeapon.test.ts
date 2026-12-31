/** Every weapon ranked for one member, whatever a run's settings leave out */
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { compareTeamKqm, optimizeTeamKqm } from '../kqm'
import type { KqmStep, KqmWeapon } from '../kqmTypes'
import {
  kqmEveryWeapon,
  kqmWeaponGroup,
  kqmWeapons,
  kqmWithEveryWeapon,
} from '../kqmWeapons'
import { ayaka, setup, shenhe } from './kqmTestTeam'

const id = ({ key, refinement }: KqmWeapon) => `${key} R${refinement}`
const at = (weapons: readonly KqmWeapon[], key: string) =>
  weapons.filter((w) => w.key === key).map((w) => w.refinement)

describe('kqmEveryWeapon', () => {
  const swords = kqmEveryWeapon(ayaka)

  it('has each at the refinements worth comparing', () => {
    // Battle Pass; 4★ event wish, Starglitter shop, standard wish
    for (const key of [
      'TheBlackSword',
      'TheAlleyFlash',
      'BlackcliffLongsword',
      'FavoniusSword',
      'MoonweaversDawn',
    ])
      expect([key, at(swords, key)]).toEqual([key, [1, 5]])
    // forged, event; the 3★ KQM counts
    for (const key of ['AmenomaKageuchi', 'CinnabarSpindle', 'HarbingerOfDawn'])
      expect([key, at(swords, key)]).toEqual([key, [5]])
    // 5★ standard and event wish; one-copy rewards
    for (const key of [
      'AquilaFavonia',
      'SkywardBlade',
      'MistsplitterReforged',
      'SwordOfDescension',
    ])
      expect([key, at(swords, key)]).toEqual([key, [1]])
  })

  it('leaves none of the member’s type out, and has none twice', () => {
    for (const ck of [ayaka, shenhe, 'Furina', 'Nahida', 'Navia'] as const) {
      const every = kqmEveryWeapon(ck)
      expect(new Set(every.map(id)).size).toBe(every.length)
      expect(new Set(every.map((w) => w.key))).toEqual(
        new Set(kqmWeapons(ck, undefined, { all: true }).map((w) => w.key))
      )
      for (const { key } of every)
        expect(getWeaponStat(key).weaponType).toBe(getCharWeaponType(ck))
    }
  })

  it('has a free one at the refinement set for it, the others as compared', () => {
    const kqm: TeamOptKqm = {
      ...defaultTeamOptKqm,
      refinements: { ExaiphanesBlade: 5, TheAlleyFlash: 3 },
    }
    expect(at(swords, 'ExaiphanesBlade')).toEqual([1])
    expect(at(kqmEveryWeapon(ayaka, kqm), 'ExaiphanesBlade')).toEqual([5])
    expect(at(kqmEveryWeapon(ayaka, kqm), 'TheAlleyFlash')).toEqual([1, 5])
  })
})

describe('kqmWithEveryWeapon', () => {
  const held = { key: 'MistsplitterReforged', refinement: 3 } as const

  it('allows them to the member alone, with the one it holds', () => {
    const kqm: TeamOptKqm = {
      ...defaultTeamOptKqm,
      signature: { [ayaka]: 1, [shenhe]: 1 },
      lockedWeapons: { [shenhe]: [{ key: 'FavoniusLance', refinement: 5 }] },
      compareRefinements: { bp: [1, 5] },
    }
    const all = kqmWithEveryWeapon(kqm, ayaka, held)
    expect(all.lockedWeapons![shenhe]).toEqual(kqm.lockedWeapons![shenhe])
    expect(all.signature).toEqual({ [shenhe]: 1 })
    expect(all.lockedWeapons![ayaka]).toEqual([...kqmEveryWeapon(ayaka), held])
    expect(
      kqmWithEveryWeapon(kqm, ayaka, { ...held, refinement: 1 }).lockedWeapons![
        ayaka
      ]
    ).toEqual(kqmEveryWeapon(ayaka))
    expect(kqm.signature).toEqual({ [ayaka]: 1, [shenhe]: 1 })
  })

  it('ranks them on the run’s team, those the run ranked as it did', async () => {
    const args = { ...setup(), gender: 'F' as const }
    const { teamOpt } = args
    const result = (await optimizeTeamKqm({ ...args, maxRounds: 1 }))!
    const own = result.builds[ayaka]!
    const steps: KqmStep[] = []
    const all = (await compareTeamKqm({
      ...args,
      teamOpt: {
        ...teamOpt,
        kqm: kqmWithEveryWeapon(teamOpt.kqm, ayaka, own.weapon),
      },
      result,
      characterKey: ayaka,
      weapon: own.weapon,
      sets: own.sets,
      onStep: (step) => void steps.push(step),
    }))!
    const { weapons } = all.rankings[ayaka]!
    const oneCopy = result.builds[shenhe]!.weapon.key
    expect(weapons.map((o) => id(o.weapon)).sort()).toEqual(
      kqmEveryWeapon(ayaka)
        .filter((w) => w.key !== oneCopy)
        .map(id)
        .sort()
    )
    expect(weapons.length).toBeGreaterThan(
      result.rankings[ayaka]!.weapons.length
    )
    expect(all.builds[shenhe]!.weapon).toEqual(result.builds[shenhe]!.weapon)
    let shared = 0
    for (const option of result.rankings[ayaka]!.weapons) {
      const same = weapons.find((o) => id(o.weapon) === id(option.weapon))
      if (!same) continue
      shared++
      expect(Math.abs(same.total / option.total - 1)).toBeLessThan(0.01)
    }
    expect(shared).toBeGreaterThan(5)
    // (what the page's bar shows)
    const counts = steps.flatMap((s) => (s.stage === 'rank' ? [s.count] : []))
    expect(counts.some((c) => c && c.total >= weapons.length)).toBe(true)
    expect(weapons.some((o) => kqmWeaponGroup(o.weapon.key) === 'wish5')).toBe(
      true
    )
  })
})
