import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, data, heal, key, normal_dmg_ } =
  weaponFormulas.TheBlackSword

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: normal_dmg_,
        },
        {
          node: charged_dmg_,
        },
        {
          node: infoMut(heal, { name: stg('healing') }),
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
