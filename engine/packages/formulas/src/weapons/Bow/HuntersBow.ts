import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { dataObjForWeaponSheet } from '../dataUtil'

const key = 'HuntersBow' satisfies WeaponKey
export const data = dataObjForWeaponSheet(key)
