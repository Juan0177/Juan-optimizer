import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  all_dmg_,
  condPassive,
  condPassivePath,
  condWithShield,
  condWithShieldPath,
  data,
  key,
  shield,
} = weaponFormulas.TheBell

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: st('takeDmg'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(shield, { name: stg('dmgAbsorption') }),
            },
            {
              text: stg('cd'),
              value: 45,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condWithShield,
      path: condWithShieldPath,
      header: headerTemplate(key, st('conditional')),
      name: st('protectedByShield'),
      states: {
        protected: {
          fields: [
            {
              node: all_dmg_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
