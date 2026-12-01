import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { all_dmg_, atk_, condStack, condStackPath, data, key } =
  weaponFormulas.PrimordialJadeWingedSpear

const sheet: IWeaponSheet = {
  document: [
    {
      value: condStack,
      path: condStackPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.none'),
      states: Object.fromEntries(
        range(1, 7).map((i) => [
          i,
          {
            name: st('hits', { count: i }),
            fields: [{ node: atk_ }, { node: all_dmg_ }],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
