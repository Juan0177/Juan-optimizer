import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'BraveHeart' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.BraveHeart, 2, percent(0.18))
export const [condPath, condNode] = cond(key, 'hp')
export const set4 = greaterEq(
  input.artSet.BraveHeart,
  4,
  enemyHpUptime(condNode, '50', percent(0.3))
)

export const data: Data = dataObjForArtifactSheet(key, {
  premod: {
    atk_: set2,
    all_dmg_: set4,
  },
})
