import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condNode, condPath, data, key, passive_dmg_, stacks, stacks_dmg_ } =
  weaponFormulas.MistsplitterReforged

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: allElementKeys.map((ele) => ({
        node: passive_dmg_[`${ele}_dmg_`],
      })),
    },
    {
      value: condNode,
      path: condPath,
      name: trm('emblem'),
      header: headerTemplate(key, st('stacks')),
      states: Object.fromEntries(
        stacks.map((stack) => [
          stack,
          {
            name: st('stack', { count: Number.parseInt(stack) }),
            fields: allElementKeys.map((ele) => ({
              node: stacks_dmg_[`${ele}_dmg_`],
            })),
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
