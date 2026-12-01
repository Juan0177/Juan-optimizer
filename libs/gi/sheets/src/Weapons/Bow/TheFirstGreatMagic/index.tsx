import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, charged_dmg_, data, key, moveSPD_ } =
  weaponFormulas.TheFirstGreatMagic

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: charged_dmg_,
        },
      ],
    },
    {
      header: headerTemplate(key, st('stacks')),
      fields: [
        {
          node: atk_,
        },
        {
          canShow: (data) => data.get(moveSPD_).value > 0,
          node: moveSPD_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
