import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, dmg_, key } = weaponFormulas.FilletBlade

const cd_Src = [-1, 15, 14, 13, 12, 11]
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: infoMut(dmg_, { name: st('dmg') }),
        },
        {
          text: stg('cd'),
          value: (data) => cd_Src[data.get(input.weapon.refinement).value],
          unit: 's',
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
