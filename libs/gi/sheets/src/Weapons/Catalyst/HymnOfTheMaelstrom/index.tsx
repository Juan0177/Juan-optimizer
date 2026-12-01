import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_baseDisp,
  atk_moreDisp,
  condFrozenSwirl,
  condFrozenSwirlPath,
  condStacks,
  condStacksPath,
  data,
  heal_,
  hp_base,
  hp_more,
  key,
  stacksArr,
} = weaponFormulas.HymnOfTheMaelstrom

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: heal_,
        },
      ],
    },
    {
      value: condStacks,
      path: condStacksPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: st('afterPerformHeal'),
      states: objKeyMap(stacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: infoMut(hp_base, { path: 'hp_' }),
          },
          {
            node: infoMut(atk_baseDisp, { path: 'atk_', isTeamBuff: true }),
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
      value: condFrozenSwirl,
      path: condFrozenSwirlPath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('frozenSwirlCond'),
      canShow: unequal(condStacks, undefined, 1),
      states: {
        on: {
          fields: [
            {
              node: hp_more,
            },
            {
              node: atk_moreDisp,
            },
            {
              text: stg('duration'),
              value: 5,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
