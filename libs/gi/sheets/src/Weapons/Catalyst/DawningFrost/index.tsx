import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_eleMas,
  condChargedHit,
  condChargedHitPath,
  condSkillHit,
  condSkillHitPath,
  data,
  key,
  skill_eleMas,
} = weaponFormulas.DawningFrost

const sheet: IWeaponSheet = {
  document: [
    {
      value: condChargedHit,
      path: condChargedHitPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.charged'),
      states: {
        on: {
          fields: [
            {
              node: charged_eleMas,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condSkillHit,
      path: condSkillHitPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: skill_eleMas,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
