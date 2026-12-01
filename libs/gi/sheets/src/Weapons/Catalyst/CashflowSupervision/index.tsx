import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atkSPD_,
  atk_,
  charged_dmg_,
  condHpChanges,
  condHpChangesPath,
  data,
  hpChangesArr,
  key,
  normal_dmg_,
  stellarconduct_dmg_,
} = weaponFormulas.CashflowSupervision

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
      value: condHpChanges,
      path: condHpChangesPath,
      header: headerTemplate(key, st('stacks')),
      name: st('hpChange'),
      states: objKeyMap(hpChangesArr, (changes) => ({
        name: st('times', { count: changes }),
        fields: [
          {
            node: normal_dmg_,
          },
          {
            node: charged_dmg_,
          },
          {
            node: stellarconduct_dmg_,
          },
          {
            node: atkSPD_,
          },
          {
            text: stg('duration'),
            value: 4,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 0.3,
            fixed: 1,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
