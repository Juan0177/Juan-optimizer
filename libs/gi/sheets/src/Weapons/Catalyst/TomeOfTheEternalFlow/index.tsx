import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmg_,
  condHpChanges,
  condHpChangesPath,
  data,
  hpChangesArr,
  hp_,
  key,
} = weaponFormulas.TomeOfTheEternalFlow

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: hp_,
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
            node: charged_dmg_,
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
