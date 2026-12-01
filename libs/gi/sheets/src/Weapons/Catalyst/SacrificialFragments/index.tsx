import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, key } = weaponFormulas.SacrificialFragments

const sheet: IWeaponSheet = {
  document: [{ header: headerTemplate(key), fields: [] }],
}
export default new WeaponSheet(sheet, data)
