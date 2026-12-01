import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmg_,
  charged_dmg_arrow_,
  condPassive,
  condPassivePath,
  data,
  key,
  normal_dmg_,
  normal_dmg_arrow_,
} = weaponFormulas.AmosBow

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: normal_dmg_,
        },
        {
          node: charged_dmg_,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: trm('condName'),
      states: objKeyMap(range(1, 5), (i) => ({
        name: st('seconds', { count: i / 10 }),
        fields: [
          {
            node: normal_dmg_arrow_,
          },
          {
            node: charged_dmg_arrow_,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
