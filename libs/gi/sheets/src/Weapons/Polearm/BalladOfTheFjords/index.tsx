import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { unequal } from '@genshin-optimizer/gi/wr'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, eleMas, key } = weaponFormulas.BalladOfTheFjords

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('talents.passive')),
      canShow: unequal(eleMas, 0, 1),
      fields: [
        {
          node: eleMas,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
