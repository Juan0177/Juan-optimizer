import type { FilterConfigs, SortConfigs } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type { WeaponSortKey } from '@genshin-optimizer/gi/db'
import type { IWeapon } from '@genshin-optimizer/gi/good'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { allStats } from '@genshin-optimizer/gi/stats'

/** The weapons' names, for one sort or filter of a list that has many of the same weapon */
function weaponNames() {
  const names = new Map<WeaponKey, string>()
  return (key: WeaponKey) => {
    let name = names.get(key)
    if (name === undefined) {
      name = i18n.t(`weaponNames_gen:${key}`) as string
      names.set(key, name)
    }
    return name
  }
}

export function weaponSortConfigs(): SortConfigs<WeaponSortKey, IWeapon> {
  const nameOf = weaponNames()
  return {
    level: (wp) => wp.level * (wp.ascension + 1),
    rarity: (wp) => allStats.weapon.data[wp.key].rarity,
    name: (wp) => nameOf(wp.key),
  }
}
export function weaponFilterConfigs(): FilterConfigs<
  | 'rarity'
  | 'weaponType'
  | 'name'
  | 'locked'
  | 'showInventory'
  | 'showEquipped'
  | 'locations',
  IWeapon
> {
  const nameOf = weaponNames()
  return {
    rarity: (wp, filter) =>
      filter.includes(allStats.weapon.data[wp.key].rarity),
    weaponType: (wp, filter) =>
      filter.includes(allStats.weapon.data[wp.key].weaponType),
    name: (wp, filter) =>
      !filter || nameOf(wp.key).toLowerCase().includes(filter.toLowerCase()),
    locked: (wp, filter) => {
      if (filter.includes('locked') && wp.lock) return true
      if (filter.includes('unlocked') && !wp.lock) return true
      return false
    },
    showEquipped: () => true, // Per character filtering is applied in `locations`
    showInventory: (wp, filter) => (!wp.location ? filter : true),
    locations: (wp, filter, filters) =>
      wp.location && !filters['showEquipped']
        ? filter.includes(wp.location)
        : true,
  }
}

export const weaponSortMap: Partial<Record<WeaponSortKey, WeaponSortKey[]>> = {
  name: ['name'],
  level: ['level', 'rarity', 'name'],
  rarity: ['rarity', 'level', 'name'],
}
