import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, condPassive, condPassivePath, data, key } =
  weaponFormulas.FerrousShadow

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      // TODO: need st("lessPercentHP", { percent: xx }) to change depending on the weapon refinement.
      // Probably need to change IConditional.name to have (data:Data)=>ReactNode as well.
      name: trm('condName'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: charged_dmg_,
            },
            {
              text: trm('resistance'),
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
