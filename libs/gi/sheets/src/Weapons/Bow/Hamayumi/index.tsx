import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmg,
  charged_passive,
  condPassive,
  condPassivePath,
  data,
  key,
  normal_dmg,
  normal_passive,
} = weaponFormulas.Hamayumi

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: normal_dmg,
        },
        {
          node: charged_dmg,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      name: trm('condName'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: normal_passive,
            },
            {
              node: charged_passive,
            },
          ],
        },
      },
    },
  ],
}

export default new WeaponSheet(sheet, data)
