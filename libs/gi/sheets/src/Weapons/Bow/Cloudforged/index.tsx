import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condEnergyStacks,
  condEnergyStacksPath,
  data,
  eleMas,
  energyStacksArr,
  key,
} = weaponFormulas.Cloudforged

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('stacks')),
      path: condEnergyStacksPath,
      value: condEnergyStacks,
      name: trm('cond'),
      states: objKeyMap(energyStacksArr, (stack) => ({
        name: st('times', { count: stack }),
        fields: [
          {
            node: eleMas,
          },
          {
            text: stg('duration'),
            value: 18,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
