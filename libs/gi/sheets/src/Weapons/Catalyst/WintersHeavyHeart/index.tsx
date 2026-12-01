import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, data, key, normal_eleMas, stellar_dmg_obj, stellar_eleMas } =
  weaponFormulas.WintersHeavyHeart

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: normal_eleMas,
        },
        {
          node: atk_,
        },
        {
          node: stellar_eleMas,
        },
        ...Object.values(stellar_dmg_obj).map((node) => ({ node })),
      ],
    },
  ],
}

export default new WeaponSheet(sheet, data)
