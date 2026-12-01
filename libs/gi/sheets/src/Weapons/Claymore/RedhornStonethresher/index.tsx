import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmgInc, data, def_, key, normal_dmgInc } =
  weaponFormulas.RedhornStonethresher

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: def_,
        },
        {
          node: normal_dmgInc,
        },
        {
          node: charged_dmgInc,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
