import { getUnitStr } from '@genshin-optimizer/common/util'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { allStats, getWeaponStat } from '@genshin-optimizer/gi/stats'

type LeveledWeapon = Pick<ICachedWeapon, 'key' | 'level' | 'ascension'>

/** A weapon's own stats at its level: what its sheet computes, straight from the game's tables */
export function weaponStats({ key, level, ascension }: LeveledWeapon) {
  const { mainStat, subStat, ascensionBonus } = getWeaponStat(key)
  const at = (base: number, curve: string) =>
    base * (allStats.weapon.expCurve as Record<string, number[]>)[curve][level]
  const stats = [
    {
      key: mainStat.type as string,
      value:
        at(mainStat.base, mainStat.curve) +
        (ascensionBonus.atk?.[ascension] ?? 0),
    },
  ]
  if (subStat?.type)
    stats.push({
      key: subStat.type,
      value: at(subStat.base, subStat.curve),
    })
  return stats
}

/** Those stats as the game shows them: ATK 510, Crit Rate 27.6% */
export const weaponStatTexts = (weapon: LeveledWeapon) =>
  weaponStats(weapon).map(({ key, value }) => ({
    key,
    text:
      getUnitStr(key) === '%'
        ? `${(value * 100).toFixed(1)}%`
        : `${Math.round(value)}`,
  }))
