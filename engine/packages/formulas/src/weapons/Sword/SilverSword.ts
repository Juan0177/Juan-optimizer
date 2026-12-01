import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { dataObjForWeaponSheet } from '../dataUtil'

const key = 'SilverSword' satisfies WeaponKey
export const data = dataObjForWeaponSheet(key)
