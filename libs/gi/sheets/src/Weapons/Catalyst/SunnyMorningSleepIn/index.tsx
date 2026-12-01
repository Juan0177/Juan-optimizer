import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterBurst_eleMas,
  afterSkill_eleMas,
  condAfterBurst,
  condAfterBurstPath,
  condAfterSkill,
  condAfterSkillPath,
  condSwirl,
  condSwirlPath,
  data,
  key,
  swirl_eleMas,
} = weaponFormulas.SunnyMorningSleepIn

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condSwirlPath,
      value: condSwirl,
      name: st('swirlReaction.base'),
      states: {
        on: {
          fields: [
            {
              node: swirl_eleMas,
            },
            {
              text: stg('duration'),
              value: '6',
              unit: 's',
            },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterSkillPath,
      value: condAfterSkill,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: afterSkill_eleMas,
            },
            {
              text: stg('duration'),
              value: '9',
              unit: 's',
            },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterBurstPath,
      value: condAfterBurst,
      name: st('hitOp.burst'),
      states: {
        on: {
          fields: [
            {
              node: afterBurst_eleMas,
            },
            {
              text: stg('duration'),
              value: '30',
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
