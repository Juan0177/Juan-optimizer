import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmg_,
  condHits,
  condHitsPath,
  data,
  hitsArr,
  key,
  normal_dmg_,
} = weaponFormulas.BalladOfTheBoundlessBlue

const sheet: IWeaponSheet = {
  document: [
    {
      value: condHits,
      path: condHitsPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.normalOrCharged'),
      states: objKeyMap(hitsArr, (hit) => ({
        name: st('hits', { count: hit }),
        fields: [
          {
            node: normal_dmg_,
          },
          {
            node: charged_dmg_,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 0.3,
            fixed: 1,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
