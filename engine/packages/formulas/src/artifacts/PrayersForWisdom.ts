import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import type { Data } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifactSheet } from './dataUtil'

export const key = 'PrayersForWisdom' satisfies ArtifactSetKey

export const data: Data = dataObjForArtifactSheet(key)
