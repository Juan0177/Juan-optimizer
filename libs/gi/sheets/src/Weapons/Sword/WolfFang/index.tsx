import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  burst_critRate_,
  burst_dmg_,
  condBurstStacks,
  condBurstStacksPath,
  condSkillStacks,
  condSkillStacksPath,
  data,
  key,
  skill_critRate_,
  skill_dmg_,
  stacksArr,
} = weaponFormulas.WolfFang

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: skill_dmg_,
        },
        {
          node: burst_dmg_,
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      value: condSkillStacks,
      path: condSkillStacksPath,
      name: st('hitOp.skill'),
      states: objKeyMap(stacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: skill_critRate_,
          },
          {
            text: stg('duration'),
            value: 10,
            unit: 's',
          },
        ],
      })),
    },
    {
      header: headerTemplate(key, st('conditional')),
      value: condBurstStacks,
      path: condBurstStacksPath,
      name: st('hitOp.burst'),
      states: objKeyMap(stacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: burst_critRate_,
          },
          {
            text: stg('duration'),
            value: 10,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
