import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterSkillAtk_,
  condAfterSkill,
  condAfterSkillPath,
  condNoEnergy,
  condNoEnergyPath,
  data,
  key,
  noEnergyAtk_,
  noEnergyCritDMG_,
} = weaponFormulas.Azurelight

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      value: condAfterSkill,
      path: condAfterSkillPath,
      name: st('afterUse.skill'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: afterSkillAtk_,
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
    {
      value: condNoEnergy,
      path: condNoEnergyPath,
      canShow: equal(condAfterSkill, 'on', 1),
      name: trm('cond'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: noEnergyAtk_,
            },
            {
              node: noEnergyCritDMG_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
