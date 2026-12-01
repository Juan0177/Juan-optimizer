import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condPyroReaction,
  condPyroReactionPath,
  data,
  key,
  pyroReaction_skill_dmg_,
} = weaponFormulas.EarthShaker

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPyroReaction,
      path: condPyroReactionPath,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.team.pyro'),
      states: {
        on: {
          fields: [
            {
              node: pyroReaction_skill_dmg_,
            },
            {
              text: stg('duration'),
              value: 8,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
