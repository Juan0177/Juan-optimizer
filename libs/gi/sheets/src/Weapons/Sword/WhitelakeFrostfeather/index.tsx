import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  condPassive,
  condPassivePath,
  data,
  key,
  passiveRange,
  stellar_critDMG_obj,
} = weaponFormulas.WhitelakeFrostfeather

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('stacks'),
      states: objKeyMap(passiveRange, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: atk_,
          },
          ...Object.values(stellar_critDMG_obj).map((node) => ({ node })),
          {
            text: stg('duration'),
            value: 8,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 0.1,
            unit: 's',
            fixed: 1,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
