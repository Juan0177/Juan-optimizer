import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atkSPD_, atk_, condPassive, condPassivePath, data, key } =
  weaponFormulas.CompoundBow

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.normalOrCharged'),
      states: Object.fromEntries(
        range(1, 4).map((i) => [
          i,
          {
            name: st('hits', { count: i }),
            fields: [
              {
                node: atk_,
              },
              {
                node: atkSPD_,
              },
            ],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
