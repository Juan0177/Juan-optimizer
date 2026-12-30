import { getAppStorageKind } from '@genshin-optimizer/common/database'

/** Whether this browser has what the sync needs (its data in IndexedDB, and what each round uses) */
export const isPossible = () =>
  getAppStorageKind() === 'indexeddb' &&
  typeof navigator.locks?.request === 'function' &&
  typeof CompressionStream === 'function' &&
  typeof BroadcastChannel === 'function'
