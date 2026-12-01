import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  charArr,
  condNatlanOrNonEle,
  condNatlanOrNonElePath,
  data,
  eleMas,
  key,
} = weaponFormulas.ChainBreaker

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('stacks')),
      value: condNatlanOrNonEle,
      path: condNatlanOrNonElePath,
      name: trm('condName'),
      states: objKeyMap(charArr, (n) => ({
        name: st('members', { count: n }),
        fields: [{ node: atk_ }, { node: eleMas }],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
