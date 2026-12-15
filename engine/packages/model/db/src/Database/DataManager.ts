import type { Database } from '@genshin-optimizer/common/database'
import { DataManagerBase } from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import type { IGO, ImportResult } from './exim'
export class DataManager<
  CacheKey extends string,
  DataKey extends string,
  CacheValue extends StorageValue,
  StorageValue,
  DatabaseType extends Database,
> extends DataManagerBase<
  CacheKey,
  DataKey,
  CacheValue,
  StorageValue,
  DatabaseType
> {
  exportGOOD(go: Partial<IGOOD & IGO>) {
    go[this.dataKey] = Object.entries(this.data).map(([id, value]) => ({
      ...this.deCache(value),
      id,
    }))
  }
  importGOOD(go: IGOOD & IGO, _result: ImportResult) {
    const entries = go[this.dataKey]
    if (entries && Array.isArray(entries))
      entries.forEach((ele) => ele.id && this.replace(ele.id, ele))
  }
  async importGOODAsync(
    go: IGOOD & IGO,
    _result: ImportResult,
    onStep?: (done: number, total: number) => Promise<void> | void
  ) {
    const entries = go[this.dataKey]
    if (!entries || !Array.isArray(entries)) return
    for (let i = 0; i < entries.length; i++) {
      const ele = entries[i]
      if (ele?.id) this.replace(ele.id, ele)
      if (onStep) await onStep(i + 1, entries.length)
    }
  }
}
