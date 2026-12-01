import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condPassive, condPassivePath, data, key, skill_dmgInc } =
  weaponFormulas.CinnabarSpindle

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('name'),
      states: {
        on: {
          fields: [
            {
              node: skill_dmgInc,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
