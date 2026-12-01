import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SacrificialFragments' satisfies WeaponKey

export const data = dataObjForWeaponSheet(key)
