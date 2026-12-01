import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterDmg_atk_,
  afterSkill_atk_,
  condAfterDmg,
  condAfterDmgPath,
  condAfterSkill,
  condAfterSkillPath,
  condNoShield,
  condNoShieldPath,
  data,
  key,
  noShield_hp_,
} = weaponFormulas.BeaconOfTheReedSea

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterSkillPath,
      value: condAfterSkill,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: afterSkill_atk_,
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
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterDmgPath,
      value: condAfterDmg,
      name: st('takeDmg'),
      states: {
        on: {
          fields: [
            {
              node: afterDmg_atk_,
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
    {
      header: headerTemplate(key, st('conditional')),
      path: condNoShieldPath,
      value: condNoShield,
      name: st('notProtectedByShield'),
      states: {
        on: {
          fields: [
            {
              node: noShield_hp_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
