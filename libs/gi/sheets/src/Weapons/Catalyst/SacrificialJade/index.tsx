import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condOffField, condOffFieldPath, data, eleMas, hp_, key } =
  weaponFormulas.SacrificialJade

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      path: condOffFieldPath,
      value: condOffField,
      name: trm('condOffField'),
      states: {
        on: {
          fields: [
            {
              node: hp_,
            },
            {
              node: eleMas,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
