import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condNode, condPath, data, key, normal_dmg_, passive_dmg_ } =
  weaponFormulas.HaranGeppakuFutsu

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        // Passive
        ...allElementKeys.map((ele) => {
          return { node: passive_dmg_[`${ele}_dmg_`] }
        }),
      ],
    },
    {
      value: condNode,
      path: condPath,
      name: trm('consumed'),
      header: headerTemplate(key, st('conditional')),
      states: objKeyMap(range(1, 2), (i) => ({
        name: st('stack', { count: i }),
        fields: [{ node: normal_dmg_ }],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
