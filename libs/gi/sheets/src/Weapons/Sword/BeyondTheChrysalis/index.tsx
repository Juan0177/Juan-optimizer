import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  codnDefiancePath,
  condDefiance,
  condDevotion,
  condDevotionPath,
  data,
  defiance_stellarswirl_dmg_,
  devotion_critDMG_,
  key,
} = weaponFormulas.BeyondTheChrysalis

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condDevotion,
      path: condDevotionPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('devotionCond'),
      states: {
        on: {
          fields: [
            {
              node: devotion_critDMG_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condDefiance,
      path: codnDefiancePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('defianceCond'),
      states: {
        on: {
          fields: [
            {
              node: defiance_stellarswirl_dmg_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
