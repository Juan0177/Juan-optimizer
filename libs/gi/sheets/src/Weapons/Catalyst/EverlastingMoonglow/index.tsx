import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, heal_, key, normal_dmgInc } = weaponFormulas.EverlastingMoonglow

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: heal_,
        },
        {
          node: normal_dmgInc,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
