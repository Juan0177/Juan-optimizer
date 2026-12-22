import { deepClone, objKeyMap, objMap } from '@genshin-optimizer/common/util'
import { allMainStatKeys, allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { input } from './formula'
import type { ReadNode } from './type'
import { setReadNodeKeys } from './utils'

const dynamic = setReadNodeKeys(
  deepClone({ dyn: { ...input.art, ...input.artSet } })
)

export const dynamicData = {
  art: objKeyMap(
    [...allMainStatKeys, ...allSubstatKeys],
    (key) => dynamic.dyn[key]
  ),
  artSet: objMap(input.artSet, (_, key) => dynamic.dyn[key]),
}

/** `dynamicData` of one of several members with variables: `owner|stat` instead of `stat` */
export function dynamicDataOf(owner: string): typeof dynamicData {
  const own = (node: ReadNode<number>): ReadNode<number> => ({
    ...node,
    path: ['dyn', `${owner}|${node.path[1]}`],
  })
  return {
    art: objMap(dynamicData.art, own),
    artSet: objMap(dynamicData.artSet, own),
  }
}
