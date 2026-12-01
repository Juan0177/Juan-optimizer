import { cond, weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, heal, key } = weaponFormulas.PrototypeAmber

const [condPassivePath, condPassive] = cond(key, 'Gliding')
const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      name: st('afterUse.burst'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [{ node: infoMut(heal, { name: stg('healing') }) }],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
