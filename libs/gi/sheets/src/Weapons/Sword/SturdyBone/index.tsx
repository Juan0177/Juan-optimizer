import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condAfterSprint, condAfterSprintPath, data, key, normal_dmgInc } =
  weaponFormulas.SturdyBone

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      value: condAfterSprint,
      path: condAfterSprintPath,
      name: st('afterUse.sprint'),
      states: {
        on: {
          fields: [
            {
              node: normal_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: 18,
            },
            {
              text: stg('duration'),
              value: 7,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
