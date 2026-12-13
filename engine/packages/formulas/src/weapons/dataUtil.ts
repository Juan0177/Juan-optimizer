import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  allCharacterKeys,
  type RegionKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allStats,
  getCharStat,
  getWeaponStat,
} from '@genshin-optimizer/gi/stats'
import type { Data, DisplaySub } from '@genshin-optimizer/gi/wr'
import {
  constant,
  inferInfoMut,
  infoMut,
  input,
  lookup,
  mergeData,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'

/** 1 when the wielder is from `region` (its character data), else 0 */
export const wielderFrom = (region: RegionKey) =>
  lookup(
    input.charKey,
    objKeyMap(
      allCharacterKeys.filter((k) => getCharStat(k)?.region === region),
      () => constant(1)
    ),
    naught
  )

export function dataObjForWeaponSheet(
  key: WeaponKey,
  additional: Data = {},
  displayWeapon: DisplaySub = {}
): Data {
  const { weaponType, mainStat, subStat, ascensionBonus } = getWeaponStat(key)
  const result: Data = {
    base: {},
    premod: {},
    total: {},
    weapon: {
      key: constant(key),
      type: constant(weaponType),
    },
    display: {
      [`weapon:${key}`]: displayWeapon,
    },
  }
  const merging = [result]

  if (
    mainStat.type !== 'atk' &&
    mainStat.type !== 'def' &&
    mainStat.type !== 'hp'
  )
    throw new Error('Main stat type must be `atk`')
  const mainStatNode = infoMut(
    sum(
      prod(
        mainStat.base,
        subscript(input.weapon.lvl, allStats.weapon.expCurve[mainStat.curve])
      ),
      subscript(input.weapon.asc, ascensionBonus['atk'] ?? [])
    ),
    { path: mainStat.type }
  )
  merging.push({
    base: { [mainStat.type]: input.weapon.main },
    weapon: { main: mainStatNode },
  })

  if (subStat?.type) {
    if (
      subStat.type === 'atk' ||
      subStat.type === 'def' ||
      subStat.type === 'hp'
    )
      throw new Error('SubStat cannot be `atk`, `def`, or `hp`')
    const substatNode = infoMut(
      prod(
        subStat.base,
        subscript(input.weapon.lvl, allStats.weapon.expCurve[subStat.curve])
      ),
      { path: subStat.type }
    )
    merging.push({
      premod: { [subStat.type]: input.weapon.sub },
      weapon: { sub: substatNode },
    })
  }
  return mergeData([...merging, inferInfoMut(additional, key)])
}
