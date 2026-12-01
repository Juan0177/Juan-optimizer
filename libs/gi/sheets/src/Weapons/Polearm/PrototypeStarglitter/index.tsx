import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, condStack, condStackPath, data, key, normal_dmg_ } =
  weaponFormulas.PrototypeStarglitter

const sheet: IWeaponSheet = {
  document: [
    {
      value: condStack,
      path: condStackPath,
      header: headerTemplate(key, st('stacks')),
      name: st('afterUse.skill'),
      states: Object.fromEntries(
        range(1, 2).map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [{ node: normal_dmg_ }, { node: charged_dmg_ }],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
