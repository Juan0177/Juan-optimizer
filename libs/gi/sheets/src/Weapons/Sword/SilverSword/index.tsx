import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { WeaponSheet } from '../../WeaponSheet'

const { data } = weaponFormulas.SilverSword

const sheet: IWeaponSheet = {
  document: [],
}
export default new WeaponSheet(sheet, data)
