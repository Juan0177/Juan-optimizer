import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atkSPD_,
  condStacks,
  condStacksPath,
  critDMG_,
  data,
  dmg_,
  key,
  stacksArr,
} = weaponFormulas.GestOfTheMightyWolf

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: atkSPD_ }],
    },
    {
      value: condStacks,
      path: condStacksPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: st('stacks'),
      states: objKeyMap(stacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: dmg_,
          },
          {
            node: critDMG_,
          },
          {
            text: stg('duration'),
            value: 4,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 0.01,
            unit: 's',
            fixed: 2,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
