import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import bow from './Bow'
import catalyst from './Catalyst'
import claymore from './Claymore'
import polearm from './Polearm'
import sword from './Sword'
import type { WeaponSheet } from './WeaponSheet'

const WeaponData: Record<WeaponKey, WeaponSheet> = {
  ...sword,
  ...claymore,
  ...polearm,
  ...bow,
  ...catalyst,
} as const

export { weaponDisplayData as displayDataMap } from '@genshin-optimizer/engine/formulas'

export function getWeaponSheet(wKey: WeaponKey) {
  return WeaponData[wKey]
}
