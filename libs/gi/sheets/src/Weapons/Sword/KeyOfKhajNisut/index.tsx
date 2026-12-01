import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condAfterSkillStacks,
  condAfterSkillStacksPath,
  data,
  hp_,
  key,
  selfEleMas,
  stacksArr,
  teamEleMas,
  teamEleMasInactive,
} = weaponFormulas.KeyOfKhajNisut

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: hp_ }],
    },
    {
      header: headerTemplate(key, st('stacks')),
      teamBuff: true,
      path: condAfterSkillStacksPath,
      value: condAfterSkillStacks,
      name: st('hitOp.skill'),
      states: Object.fromEntries(
        stacksArr.map((stack) => [
          stack,
          {
            name: st('stack', { count: stack }),
            fields: [
              {
                node: selfEleMas,
              },
              {
                text: stg('duration'),
                value: 20,
                unit: 's',
              },
            ],
          },
        ])
      ),
    },
    {
      header: headerTemplate(key, st('teamBuff')),
      canShow: equal(condAfterSkillStacks, '3', 1),
      teamBuff: true,
      fields: [
        {
          node: teamEleMas,
        },
        {
          node: teamEleMasInactive,
        },
        {
          text: stg('duration'),
          value: 20,
          unit: 's',
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
