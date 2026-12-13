import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  cadence_ele_dmg_,
  cadence_team_ele_dmg_disp,
  cadenceCd,
  cadenceDuration,
  condCadence,
  condCadencePath,
  condMelody,
  condMelodyPath,
  data,
  energy,
  key,
  melody_atk_,
  melody_team_atk_disp,
  melodyDuration,
} = weaponFormulas.AdeptalMelody

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condMelodyPath,
      value: condMelody,
      teamBuff: true,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            { node: melody_atk_ },
            { node: melody_team_atk_disp },
            { text: stg('duration'), value: melodyDuration, unit: 's' },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condCadencePath,
      value: condCadence,
      teamBuff: true,
      name: trm('cadence'),
      states: {
        on: {
          fields: [
            ...Object.values(cadence_ele_dmg_).map((node) => ({ node })),
            ...Object.values(cadence_team_ele_dmg_disp).map((node) => ({
              node,
            })),
            { text: stg('energyRegen'), value: energy },
            { text: stg('duration'), value: cadenceDuration, unit: 's' },
            { text: stg('cd'), value: cadenceCd, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
