import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  burst_dmg_,
  condPassive,
  condPassivePath,
  data,
  key,
  skill_dmg_,
} = weaponFormulas.PolarStar

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: skill_dmg_,
        },
        {
          node: burst_dmg_,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: trm('condName'),
      states: objKeyMap(range(1, 4), (i) => ({
        name: st('stack', { count: i }),
        fields: [
          {
            node: atk_,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
