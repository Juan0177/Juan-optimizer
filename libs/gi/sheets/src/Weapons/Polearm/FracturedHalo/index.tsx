import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterShield_lc_dmg_,
  afterShield_lc_dmg_inactive,
  afterSkillBurst_atk_,
  condAfterShield,
  condAfterShieldPath,
  condAfterSkillBurst,
  condAfterSkillBurstPath,
  data,
  key,
} = weaponFormulas.FracturedHalo

const sheet: IWeaponSheet = {
  document: [
    {
      value: condAfterSkillBurst,
      path: condAfterSkillBurstPath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: afterSkillBurst_atk_,
            },
            {
              text: stg('duration'),
              value: 20,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condAfterShield,
      path: condAfterShieldPath,
      header: headerTemplate(key, st('conditional')),
      teamBuff: true,
      name: st('creatingShield'),
      states: {
        on: {
          fields: [
            {
              node: afterShield_lc_dmg_,
            },
            {
              node: afterShield_lc_dmg_inactive,
            },
            {
              text: stg('duration'),
              value: 20,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
