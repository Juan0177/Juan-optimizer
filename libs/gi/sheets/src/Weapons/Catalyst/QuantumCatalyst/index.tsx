import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  charged_dmgInc,
  condStacks,
  condStacksPath,
  data,
  eleMas,
  eleMas_stacks,
  enerRech_,
  key,
  normal_dmgInc,
} = weaponFormulas.QuantumCatalyst

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        { node: enerRech_ },
        { node: normal_dmgInc },
        { node: charged_dmgInc },
      ],
    },
    {
      value: condStacks,
      path: condStacksPath,
      header: headerTemplate(key, st('stacks')),
      name: st('elementalReaction.electro'),
      states: objKeyMap(eleMas_stacks, (i) => ({
        name: st('stack', { count: i }),
        fields: [
          { node: eleMas },
          { text: stg('duration'), value: 12, unit: 's' },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
