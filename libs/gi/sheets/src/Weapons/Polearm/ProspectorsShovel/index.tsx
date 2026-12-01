import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, electrocharged_dmg_, key, totallunarcharged_dmg_ } =
  weaponFormulas.ProspectorsShovel

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: electrocharged_dmg_,
        },
        {
          node: totallunarcharged_dmg_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
