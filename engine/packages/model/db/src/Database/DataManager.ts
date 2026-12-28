import type { Database } from '@genshin-optimizer/common/database'
import { DataManagerBase } from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import type {
  IGO,
  ImportResult,
  ImportResultCounter,
  MergeResultCounter,
} from './exim'
import { fileEntries, withIds } from './importIds'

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
  importGOOD(good: IGOOD & IGO, result: ImportResult) {
    Array.from(this.importSteps(good, result))
  }
  async importGOODAsync(
    good: IGOOD & IGO,
    result: ImportResult,
    onStep?: (done: number, total: number) => Promise<void> | void
  ) {
    const entries = good[this.dataKey]
    const total = Array.isArray(entries) ? entries.length : 0
    let done = 0
    for (const _ of this.importSteps(good, result))
      await onStep?.(Math.min(++done, total), total)
  }
  /** Where an import counts these entries (absent: they are not told of) */
  protected importCounter(
    _result: ImportResult
  ): ImportResultCounter | undefined {
    return undefined
  }
  /** Takes in the file's entries: a step each, so that the page can be drawn in between */
  protected *importSteps(
    good: IGOOD & IGO,
    result: ImportResult
  ): Generator<void> {
    const entries = fileEntries(good[this.dataKey])
    const counter = this.importCounter(result)
    if (counter) {
      counter.beforeImport = this.keys.length
      counter.import = entries.length
    }
    for (const entry of entries) {
      const key = (result.ids.get(entry.id) ?? entry.id) as CacheKey
      const before = this.savedText(key)
      const isSaved = this.replace(
        key,
        withIds(entry, result.ids) as Partial<StorageValue>
      )
      if (counter && isSaved)
        counter[
          before === undefined
            ? 'new'
            : before === this.savedText(key)
              ? 'unchanged'
              : 'changed'
        ]++
      yield
    }
  }
  /** Removes what the file does not have, or counts it as kept */
  protected *missingSteps(
    missing: readonly CacheKey[],
    isKept: boolean,
    counter: MergeResultCounter<StorageValue>
  ): Generator<void> {
    if (!isKept)
      for (const key of missing) {
        this.remove(key)
        yield
      }
    counter.kept = missing.flatMap((key) => this.get(key) ?? [])
    counter.notInImport = counter.kept.length
  }
  private savedText(key: CacheKey) {
    return key in this.data
      ? this.database.storage.getString(this.toStorageKey(key))
      : undefined
  }
}
