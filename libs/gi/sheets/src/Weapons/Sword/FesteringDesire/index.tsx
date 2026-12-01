import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, key, skill_critRate_, skill_dmg_ } =
  weaponFormulas.FesteringDesire

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: skill_dmg_,
        },
        {
          node: skill_critRate_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
