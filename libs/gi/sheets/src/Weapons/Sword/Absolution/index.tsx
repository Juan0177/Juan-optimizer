import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  bondStacksArr,
  bondStacks_dmg_,
  condBondStacks,
  condBondStacksPath,
  critDMG_,
  data,
  key,
} = weaponFormulas.Absolution

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: critDMG_,
        },
      ],
    },
    {
      value: condBondStacks,
      path: condBondStacksPath,
      header: headerTemplate(key, st('conditional')),
      name: st('bond.increases'),
      states: objKeyMap(bondStacksArr, (stack) => ({
        name: st('times', { count: stack }),
        fields: [
          {
            node: bondStacks_dmg_,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
