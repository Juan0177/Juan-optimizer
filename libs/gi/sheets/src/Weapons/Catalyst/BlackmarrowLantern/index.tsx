import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { bloom_dmg_, data, key, totalLunarbloom_dmg_ } =
  weaponFormulas.BlackmarrowLantern

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: bloom_dmg_,
        },
        {
          node: totalLunarbloom_dmg_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
