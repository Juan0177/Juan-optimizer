import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  compounding_eleMas,
  condCompounding,
  condCompoundingPath,
  condStacks,
  condStacksPath,
  critDMG_,
  data,
  key,
  stacksArr,
  stacks_eleMas,
  stacks_stellarconduct_critDMG_,
} = weaponFormulas.StarsealedEdict

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: critDMG_ }],
    },
    {
      value: condCompounding,
      path: condCompoundingPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('crystalCompounding'),
      states: {
        on: {
          fields: [
            { node: compounding_eleMas },
            { text: stg('duration'), value: 20, unit: 's' },
          ],
        },
      },
    },
    {
      value: condStacks,
      path: condStacksPath,
      header: headerTemplate(key, st('stacks')),
      name: trm('lawOfCombustion'),
      canShow: equal(condCompounding, 'on', 1),
      states: objKeyMap(stacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          { node: infoMut(stacks_eleMas, { path: 'eleMas' }) },
          {
            node: infoMut(stacks_stellarconduct_critDMG_, {
              path: 'stellarconduct_critDMG_',
            }),
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
