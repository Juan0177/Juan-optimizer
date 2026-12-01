import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  blessingStacksArr,
  burst_critRate_,
  condBlessingStacks,
  condBlessingStacksPath,
  data,
  hp_,
  key,
} = weaponFormulas.SilvershowerHeartstrings

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('stacks')),
      path: condBlessingStacksPath,
      value: condBlessingStacks,
      name: trm('cond'),
      states: objKeyMap(blessingStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: hp_,
          },
          {
            node: burst_critRate_,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
