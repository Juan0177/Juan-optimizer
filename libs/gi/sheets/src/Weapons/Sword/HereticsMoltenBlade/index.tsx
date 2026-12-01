import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, condPassive, condPassivePath, data, key, passiveRange } =
  weaponFormulas.HereticsMoltenBlade

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('stacks'),
      states: objKeyMap(passiveRange, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: atk_,
          },
          {
            text: stg('duration'),
            value: 14,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 14,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
