import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { Info, NumNode, ReadNode, StrNode } from '@genshin-optimizer/gi/wr'
import {
  customStringRead,
  equal,
  greaterEq,
  infoMut,
  input,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import type { NonStackBuff } from '@genshin-optimizer/gi/wr-types'

export const condReadNode = (path: string[]) =>
  customStringRead(['conditional', ...path])
export function cond(
  key: CharacterKey | WeaponKey | ArtifactSetKey | 'Traveler',
  subKey: string
): [path: string[], node: ReadNode<string>] {
  const path = [key, subKey]
  const node = condReadNode(path)
  return [path, node]
}

export function activeCharBuff(
  buffTargetKey: string | StrNode,
  node: NumNode,
  info: Info,
  conditionOR?: NumNode
) {
  return [
    infoMut(node, { ...info, isTeamBuff: true }),
    conditionOR
      ? any(node, equal(input.activeCharKey, buffTargetKey, 1), conditionOR)
      : equal(input.activeCharKey, buffTargetKey, node),
  ]
}
export function inactiveCharBuff(node: NumNode, info: Info) {
  return [
    infoMut(node, { ...info, isTeamBuff: true }),
    unequal(input.activeCharKey, target.charKey, node),
  ]
}

export function nonStackBuff(
  buffName: NonStackBuff,
  path: string,
  buffNode: NumNode | number
) {
  return [
    equal(input.nonStacking[buffName], input.charKey, buffNode),
    unequal(input.nonStacking[buffName], input.charKey, buffNode, {
      path,
      isTeamBuff: true,
      strikethrough: true,
    }),
  ] as const
}

export function any(v: NumNode | number, ...nodes: NumNode[]) {
  return greaterEq(sum(...nodes), 1, v)
}
