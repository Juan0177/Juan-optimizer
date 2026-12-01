import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condNode,
  condPath,
  data,
  ele_dmg_s,
  key,
  skill_dmg_s,
  stellarconduct_dmg_s,
  totems,
} = weaponFormulas.KagurasVerity

const sheet: IWeaponSheet = {
  document: [
    {
      value: condNode,
      path: condPath,
      header: headerTemplate(key, st('stacks')),
      name: st('afterUse.skill'),
      states: Object.fromEntries(
        totems.map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              {
                node: skill_dmg_s[i - 1],
              },
              {
                node: stellarconduct_dmg_s[i - 1],
              },
              ...allElementKeys.map((ele) => ({ node: ele_dmg_s[ele] })),
            ],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
