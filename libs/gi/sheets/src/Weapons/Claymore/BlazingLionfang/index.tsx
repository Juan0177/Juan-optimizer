import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condReforged,
  condReforgedPath,
  data,
  key,
  reforged_atk_,
  switchInDmg,
} = weaponFormulas.BlazingLionfang

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condReforged,
      path: condReforgedPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('reforgedBlade'),
      states: {
        on: {
          fields: [
            { node: reforged_atk_ },
            { node: infoMut(switchInDmg, { name: trm('switchInDmg') }) },
            { text: stg('cd'), value: 14, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
