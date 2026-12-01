import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  atk_2,
  condMelusines,
  condMelusinesPath,
  data,
  key,
  melusinesArr,
} = weaponFormulas.UltimateOverlordsMegaMagicSword

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: atk_,
        },
      ],
    },
    {
      value: condMelusines,
      path: condMelusinesPath,
      header: headerTemplate(key, st('stacks')),
      name: trm('condName'),
      states: objKeyMap(melusinesArr, (melusines) => ({
        name: `${melusines}`,
        fields: [
          {
            node: atk_2,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
