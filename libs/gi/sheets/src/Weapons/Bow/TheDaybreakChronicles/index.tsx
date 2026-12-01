import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { bonuses, data, key, passiveArr } = weaponFormulas.TheDaybreakChronicles

const sheet: IWeaponSheet = {
  document: bonuses.map(({ type, path, value, node }) => ({
    value,
    path,
    header: headerTemplate(key, st('stacks')),
    name: st(`hitOp.${type}`),
    states: objKeyMap(passiveArr, (v) => ({
      name: st('stack', { count: v }),
      fields: [{ node }],
    })),
  })),
}
export default new WeaponSheet(sheet, data)
