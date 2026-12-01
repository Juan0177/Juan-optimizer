import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, condStack, condStackPath, data, def_, key } =
  weaponFormulas.Deathmatch

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      value: condStack,
      path: condStackPath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName'),
      states: {
        oneOrNone: {
          name: '≤1',
          fields: [{ node: atk_ }, { node: def_ }],
        },
        moreThanOne: {
          name: '≥2',
          fields: [{ node: atk_ }, { node: def_ }],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
