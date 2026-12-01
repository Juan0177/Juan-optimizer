import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, heal_, key, normal_dmgInc } = weaponFormulas.EverlastingMoonglow

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: heal_,
        },
        {
          text: trm('name'),
          node: normal_dmgInc,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
