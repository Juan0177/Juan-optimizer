import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk1, atk2, condPassive, condPassivePath, data, hp_, key } =
  weaponFormulas.StaffOfHoma

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: hp_,
        },
        {
          node: atk1,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      teamBuff: true,
      header: headerTemplate(key),
      name: st('lessPercentHP', { percent: 50 }),
      states: {
        on: {
          fields: [
            {
              node: atk2,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
