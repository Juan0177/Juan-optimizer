import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condNode, condPath, data, heal, key } =
  weaponFormulas.WhiteIronGreatsword

const sheet: IWeaponSheet = {
  document: [
    {
      value: condNode,
      path: condPath,
      name: st('afterDefeatEnemy'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: infoMut(heal, { name: stg('healing') }),
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
