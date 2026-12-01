import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { burst_dmg_, data, key, skill_dmg_ } = weaponFormulas.TheStringless

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: skill_dmg_,
        },
        {
          node: burst_dmg_,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
