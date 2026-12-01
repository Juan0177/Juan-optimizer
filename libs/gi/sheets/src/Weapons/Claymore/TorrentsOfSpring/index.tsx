import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  base_atk_,
  complete_atk_,
  condDecree,
  condDecreePath,
  data,
  decree_stellarconduct_dmg_disp,
  key,
} = weaponFormulas.TorrentsOfSpring

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: base_atk_ }],
    },
    {
      value: condDecree,
      path: condDecreePath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('royalDecree'),
      states: {
        decree: {
          name: trm('decree'),
          fields: [
            {
              node: decree_stellarconduct_dmg_disp,
            },
            { text: stg('duration'), value: 15, unit: 's' },
          ],
        },
        complete: {
          name: trm('complete'),
          fields: [
            { node: complete_atk_ },
            {
              node: decree_stellarconduct_dmg_disp,
            },
            { text: stg('duration'), value: 15, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
