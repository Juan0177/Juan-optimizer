import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { type Data, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'LuckyDog' satisfies ArtifactSetKey

export const set2 = greaterEq(input.artSet.LuckyDog, 2, 100)
export const heal = infoMut(greaterEq(input.artSet.LuckyDog, 4, 300), {
  variant: 'heal',
})

export const data: Data = dataObjForArtifactSheet(
  key,
  {
    premod: {
      def: set2,
    },
  },
  {
    heal,
  }
)
