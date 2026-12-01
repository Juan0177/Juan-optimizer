import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, data, eleMas, key } = weaponFormulas.JadeVista

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('stacks')),
      fields: [{ node: atk_ }, { node: eleMas }],
    },
  ],
}
export default new WeaponSheet(sheet, data)
