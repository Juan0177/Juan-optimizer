import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, condPassive, condPassivePath, data, key, normal_dmg_ } =
  weaponFormulas.Slingshot

const [, trm] = trans('weapon', key)
const condPassiveStates = ['less', 'more']

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName'),
      states: objKeyMap(condPassiveStates, (state) => ({
        name: trm(state),
        fields: [
          {
            node: normal_dmg_,
          },
          {
            node: charged_dmg_,
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
