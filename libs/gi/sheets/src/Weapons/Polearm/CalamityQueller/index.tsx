import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atkInc, condStack, condStackPath, data, dmg_Nodes, key } =
  weaponFormulas.CalamityQueller

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: Object.values(dmg_Nodes).map((node) => ({ node })),
    },
    {
      value: condStack,
      path: condStackPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: trm('effectName'),
      states: Object.fromEntries(
        range(1, 6).map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              {
                node: atkInc,
              },
            ],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
