import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condStack, condStackPath, critRate_, data, key } =
  weaponFormulas.RoyalGreatsword

const sheet: IWeaponSheet = {
  document: [
    {
      value: condStack,
      path: condStackPath,
      name: st('stacks'),
      header: headerTemplate(key, st('stacks')),
      states: Object.fromEntries(
        range(1, 5).map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [{ node: critRate_ }],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
