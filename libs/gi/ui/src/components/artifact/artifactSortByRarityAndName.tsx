import type {
  ArtifactRarity,
  ArtifactSetKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeysByRelease } from '@genshin-optimizer/gi/consts'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { useSyncExternalStore } from 'react'

export function sortByRarityAndName(
  a: { key: ArtifactSetKey; grouper: ArtifactRarity },
  b: { key: ArtifactSetKey; grouper: ArtifactRarity }
) {
  if (a.grouper > b.grouper) {
    return -1
  }
  if (a.grouper < b.grouper) {
    return 1
  }

  const aName = i18n.t(`artifactNames_gen:${a.key}`)
  const bName = i18n.t(`artifactNames_gen:${b.key}`)
  if (aName < bName) {
    return -1
  }
  if (aName > bName) {
    return 1
  }

  return 0
}

/** Within a rarity, the newest set first (the game's set ids) */
export function sortByRarityAndRelease(
  a: { key: ArtifactSetKey; grouper: ArtifactRarity },
  b: { key: ArtifactSetKey; grouper: ArtifactRarity }
) {
  if (a.grouper !== b.grouper) return b.grouper - a.grouper
  return (
    allArtifactSetKeysByRelease.indexOf(b.key) -
    allArtifactSetKeysByRelease.indexOf(a.key)
  )
}

/** How the set pickers order their sets: by name, or the newest first */
export type ArtifactSetOrder = 'name' | 'release'
const ORDER_KEY = 'artifactSetOrder'
const orderListeners = new Set<() => void>()
let order: ArtifactSetOrder = (() => {
  try {
    return localStorage.getItem(ORDER_KEY) === 'release' ? 'release' : 'name'
  } catch {
    return 'name'
  }
})()

export function setArtifactSetOrder(next: ArtifactSetOrder) {
  order = next
  try {
    localStorage.setItem(ORDER_KEY, next)
  } catch {
    // (not kept: private mode or blocked storage)
  }
  for (const listener of orderListeners) listener()
}

export function useArtifactSetOrder() {
  return useSyncExternalStore(
    (listener) => {
      orderListeners.add(listener)
      return () => orderListeners.delete(listener)
    },
    () => order,
    () => 'name' as const
  )
}

export const sortSetsBy = (by: ArtifactSetOrder) =>
  by === 'release' ? sortByRarityAndRelease : sortByRarityAndName
