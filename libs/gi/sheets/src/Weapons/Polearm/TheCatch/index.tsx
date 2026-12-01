import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { burst_critRate_, burst_dmg_, data, key } = weaponFormulas.TheCatch

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: burst_dmg_ }, { node: burst_critRate_ }],
    },
  ],
}
export default new WeaponSheet(sheet, data)
