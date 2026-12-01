import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condAfterReaction, condAfterReactionPath, data, key, totalEleMas } =
  weaponFormulas.SnareHook

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterReactionPath,
      value: condAfterReaction,
      name: st('afterReaction'),
      states: {
        on: {
          fields: [
            {
              node: totalEleMas,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
