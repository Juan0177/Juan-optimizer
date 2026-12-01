import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, condPassive, condPassivePath, critDMG_, data, isTraveler, key } =
  weaponFormulas.ExaiphanesBlade

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      canShow: greaterEq(input.weapon.refinement, 2, isTraveler),
      fields: [
        {
          node: critDMG_,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      canShow: isTraveler,
      name: st('hitOp.none'),
      states: {
        on: {
          fields: [
            {
              node: atk_,
            },
            {
              text: stg('duration'),
              value: 8,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
