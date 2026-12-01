import { bowFormulas } from './Bow'
import { catalystFormulas } from './Catalyst'
import { claymoreFormulas } from './Claymore'
import { polearmFormulas } from './Polearm'
import { swordFormulas } from './Sword'

export const weaponFormulas = {
  ...swordFormulas,
  ...claymoreFormulas,
  ...polearmFormulas,
  ...bowFormulas,
  ...catalystFormulas,
}
