import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_critRate_,
  charged_dmg_,
  condPassive,
  condPassivePath,
  data,
  key,
  normal_critRate_,
  normal_dmg_,
} = weaponFormulas.CalamityOfEshu

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      name: st('protectedByShield'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: normal_dmg_,
            },
            {
              node: charged_dmg_,
            },
            {
              node: normal_critRate_,
            },
            {
              node: charged_critRate_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
