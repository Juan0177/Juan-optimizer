import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmg_,
  condAfterPlunging,
  condAfterPlungingPath,
  data,
  key,
  normal_dmg_,
  plunging_critRate_,
  plunging_dmg_,
} = weaponFormulas.FruitfulHook

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: plunging_critRate_,
        },
      ],
    },
    {
      value: condAfterPlunging,
      path: condAfterPlungingPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.plunging'),
      states: {
        on: {
          fields: [
            ...[normal_dmg_, charged_dmg_, plunging_dmg_].map((node) => ({
              node,
            })),
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
