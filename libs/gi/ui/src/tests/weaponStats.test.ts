import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { getWeaponSheet } from '@genshin-optimizer/gi/sheets'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import { dataObjForWeapon, input } from '@genshin-optimizer/gi/wr'
import { expect, it } from 'vitest'
import { weaponStats } from '../components/gear/weaponStats'

it.each([
  [1, 0],
  [20, 0],
  [20, 1],
  [70, 4],
])('a weapon’s stats at level %i, ascension %i: as its sheet works them out', (level, ascension) => {
  for (const key of allWeaponKeys) {
    const weapon = {
      key,
      level,
      ascension,
      refinement: 1,
      location: '',
      lock: false,
      id: '',
    } as ICachedWeapon
    const sheet = computeUIData([
      getWeaponSheet(key).data,
      dataObjForWeapon(weapon),
    ])
    const stats = weaponStats(weapon)
    const nodes = [input.weapon.main, input.weapon.sub].map((n) => sheet.get(n))
    expect([key, stats.map((stat) => stat.key)]).toEqual([
      key,
      nodes.flatMap(({ info }) => info.path ?? []),
    ])
    stats.forEach(({ value }, i) =>
      expect(value, key).toBeCloseTo(nodes[i].value, 8)
    )
    expect(sheet.get(input.weapon.sub2).info.path, key).toBeUndefined()
  }
})
