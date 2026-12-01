import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  burst_dmg_,
  condNormal,
  condNormalPath,
  condSkillBurst,
  condSkillBurstPath,
  data,
  key,
  normal_dmg_,
  skill_dmg_,
} = weaponFormulas.SolarPearl

const sheet: IWeaponSheet = {
  document: [
    {
      value: condNormal,
      path: condNormalPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.normal'),
      states: {
        normal: {
          fields: [
            {
              node: skill_dmg_,
            },
            {
              node: burst_dmg_,
            },
          ],
        },
      },
    },
    {
      value: condSkillBurst,
      path: condSkillBurstPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.skillOrBurst'),
      states: {
        skillBurst: {
          fields: [
            {
              node: normal_dmg_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
