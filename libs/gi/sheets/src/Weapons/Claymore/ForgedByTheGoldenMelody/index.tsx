import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condContra,
  condContraPath,
  condMovement,
  condMovementPath,
  contra_atk_,
  contra_eleMas,
  contra_stellar_dmg_obj,
  data,
  key,
  movement_atk_,
  movement_eleMas,
  movement_stellar_dmg_obj,
} = weaponFormulas.ForgedByTheGoldenMelody

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condMovement,
      path: condMovementPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('movementCond'),
      states: {
        1: {
          name: trm('move1'),
          fields: [
            {
              node: movement_atk_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
        2: {
          name: trm('move2'),
          fields: [
            {
              node: movement_eleMas,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
        3: {
          name: trm('move3'),
          fields: [
            ...Object.values(movement_stellar_dmg_obj).map((node) => ({
              node,
            })),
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
      value: condContra,
      path: condContraPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('contraCond'),
      states: {
        1: {
          name: trm('move1'),
          fields: [
            {
              node: contra_atk_,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
        2: {
          name: trm('move2'),
          fields: [
            {
              node: contra_eleMas,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
        3: {
          name: trm('move3'),
          fields: [
            ...Object.values(contra_stellar_dmg_obj).map((node) => ({ node })),
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
