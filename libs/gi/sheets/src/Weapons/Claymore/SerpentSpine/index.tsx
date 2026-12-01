import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { input } from '@genshin-optimizer/gi/wr'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { all_dmg_stack, condPassive, condPassivePath, data, key } =
  weaponFormulas.SerpentSpine

const [, trm] = trans('weapon', key)
const takeDMG_s = [-1, 3, 2.7, 2.4, 2.2, 2]

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('activeCharField'),
      states: {
        ...objKeyMap(range(1, 5), (i) => ({
          name: st('seconds', { count: i * 4 }),
          fields: [
            {
              node: all_dmg_stack,
            },
            {
              text: trm('takeMoreDmg'),
              value: (data) =>
                takeDMG_s[data.get(input.weapon.refinement).value] * i,
              unit: '%',
            },
          ],
        })),
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
