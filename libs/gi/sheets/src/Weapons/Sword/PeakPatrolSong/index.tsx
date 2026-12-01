import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condOdeMaxed,
  condOdeMaxedPath,
  condOdeStacks,
  condOdeStacksPath,
  data,
  ele_dmg_,
  key,
  odeStacksArr,
  odeStacks_def_,
  odeStacks_ele_dmg_,
} = weaponFormulas.PeakPatrolSong

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condOdeStacks,
      path: condOdeStacksPath,
      header: headerTemplate(key, st('stacks')),
      name: trm('odeCond'),
      states: objKeyMap(odeStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: odeStacks_def_,
          },
          ...Object.values(odeStacks_ele_dmg_).map((node) => ({ node })),
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      })),
    },
    {
      value: condOdeMaxed,
      path: condOdeMaxedPath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('odeMaxedCond'),
      states: {
        on: {
          fields: [
            // Show both active + inactive nodes
            ...Object.values(ele_dmg_).flatMap((nodes) =>
              nodes.map((node) => ({ node }))
            ),
            { text: stg('duration'), value: 15, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
