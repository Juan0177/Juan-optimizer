import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condSkillBurst, condSkillBurstPath, data, enerRech_, key } =
  weaponFormulas.OathswornEye

const sheet: IWeaponSheet = {
  document: [
    {
      value: condSkillBurst,
      path: condSkillBurstPath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterUse.skill'),
      states: {
        skillBurst: {
          fields: [
            {
              node: enerRech_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
