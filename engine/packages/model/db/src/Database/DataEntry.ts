import { DataEntryBase } from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import type { IGO, ImportResult } from './exim'
import { withIds } from './importIds'

export class DataEntry<
  Key extends string,
  GOkey extends string,
  CacheValue,
  StorageValue,
> extends DataEntryBase<Key, GOkey, CacheValue, StorageValue> {
  exportGOOD(go: Partial<IGO & IGOOD>) {
    go[this.dataKey] = this.data
  }
  importGOOD(
    go: IGO & IGOOD & { [k in GOkey]?: Partial<StorageValue> | never },
    { ids }: ImportResult
  ) {
    const data = go[this.dataKey]
    if (data) this.set(withIds(data, ids))
  }
}
