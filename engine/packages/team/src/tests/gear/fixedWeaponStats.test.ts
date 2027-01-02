/**
 * The stat a weapon's passive always gives (the game data's `refinementBonus`): each weapon's
 * formulas have to add it themselves.
 */
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'

const fixed = allWeaponKeys.flatMap((key) =>
  Object.entries(allStats.weapon.data[key].refinementBonus).map(
    ([stat, values]) => ({ key, stat, values })
  )
)

describe("a weapon's fixed stat", () => {
  it('is known for the weapons that have one', () => {
    expect(fixed.length).toBeGreaterThan(40)
  })

  it.each(fixed)('$key adds its $stat at each refinement', ({
    key,
    stat,
    values,
  }) => {
    const { data } = weaponFormulas[key] as { data: Data }
    const node = (data.premod as Record<string, NumNode>)[
      stat === 'dmg_' ? 'all_dmg_' : stat
    ]
    const ownStat =
      allStats.weapon.data[key].subStat?.type === stat
        ? (data.weapon!.sub as NumNode)
        : undefined
    for (let refinement = 1; refinement <= 5; refinement++) {
      const ui = computeUIData([
        data,
        {
          weapon: {
            refinement: constant(refinement),
            lvl: constant(90),
            asc: constant(6),
          },
        } as Data,
      ])
      expect(
        ui.get(node).value - (ownStat ? ui.get(ownStat).value : 0)
      ).toBeCloseTo(values![refinement], 5)
    }
  })
})
