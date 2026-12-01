import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condSelfHpChange,
  condSelfHpChangePath,
  condTeamHpChange,
  condTeamHpChangePath,
  data,
  hp_,
  key,
  selfHpChangeArr,
  skill_dmg_,
  teamHpChangeArr,
} = weaponFormulas.SplendorOfTranquilWaters

const sheet: IWeaponSheet = {
  document: [
    {
      value: condSelfHpChange,
      path: condSelfHpChangePath,
      header: headerTemplate(key, st('stacks')),
      name: st('hpChange'),
      states: objKeyMap(selfHpChangeArr, (changes) => ({
        name: st('times', { count: changes }),
        fields: [
          {
            node: skill_dmg_,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      })),
    },
    {
      value: condTeamHpChange,
      path: condTeamHpChangePath,
      header: headerTemplate(key, st('stacks')),
      name: st('otherHpChange'),
      states: objKeyMap(teamHpChangeArr, (changes) => ({
        name: st('times', { count: changes }),
        fields: [
          {
            node: hp_,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
