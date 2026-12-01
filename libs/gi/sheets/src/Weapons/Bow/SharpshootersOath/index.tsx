import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, key, weakspotDMG_ } = weaponFormulas.SharpshootersOath

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: weakspotDMG_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
