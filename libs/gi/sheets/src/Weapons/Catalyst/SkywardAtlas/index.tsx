import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, dmg, eleBonus_, key } = weaponFormulas.SkywardAtlas

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        ...allElementKeys.map((ele) => ({ node: eleBonus_[ele] })),
        {
          node: infoMut(dmg, { name: st('dmg') }),
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
