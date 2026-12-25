import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  condHealing,
  condHealingPath,
  data,
  healing_atk_,
  healing_atk_inactive,
  key,
  offField_atk_,
} = weaponFormulas.SymphonistOfScents

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: atk_,
        },
        {
          node: offField_atk_,
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condHealingPath,
      value: condHealing,
      teamBuff: true,
      name: st('afterPerformHeal'),
      states: {
        on: {
          fields: [
            {
              node: healing_atk_,
            },
            {
              node: healing_atk_inactive,
            },
            {
              text: stg('duration'),
              value: 3,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
