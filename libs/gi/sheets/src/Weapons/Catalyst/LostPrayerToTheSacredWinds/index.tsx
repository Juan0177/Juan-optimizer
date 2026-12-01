import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condPassive, condPassivePath, data, eleDmgStacks, key, moveSPD_ } =
  weaponFormulas.LostPrayerToTheSacredWinds

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: moveSPD_ }],
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('timeOnField'),
      states: objKeyMap(range(1, 4), (i) => ({
        name: st('seconds', { count: i * 4 }),
        fields: allElementKeys.map((ele) => ({ node: eleDmgStacks[ele] })),
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
