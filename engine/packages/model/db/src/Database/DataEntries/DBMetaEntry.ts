import type { Database } from '@genshin-optimizer/common/database'
import {
  allGenderKeys,
  type CharacterKey,
  type GenderKey,
  isCharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataEntry } from '../DataEntry'
import type { IGO, ImportResult } from '../exim'

export interface IDBMeta {
  name: string
  lastEdit: number
  gender: GenderKey
  optCharKey?: CharacterKey | undefined
}

const defaultDbMeta = (defaultName: string): IDBMeta => ({
  name: defaultName,
  lastEdit: 0,
  gender: 'F',
  optCharKey: undefined,
})

function validateDbMeta(
  obj: unknown,
  defaultName: string
): IDBMeta | undefined {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj))
    return undefined
  const raw = obj as Record<string, unknown>
  const rawOptCharKey = raw['optCharKey']
  if (rawOptCharKey !== undefined && typeof rawOptCharKey !== 'string')
    return undefined
  const rawGender = raw['gender']
  const gender: GenderKey =
    typeof rawGender === 'string' &&
    allGenderKeys.includes(rawGender as GenderKey)
      ? (rawGender as GenderKey)
      : 'F'
  const rawLastEdit = raw['lastEdit']
  const lastEdit =
    typeof rawLastEdit === 'number' && Number.isFinite(rawLastEdit)
      ? rawLastEdit
      : 0
  return {
    name: typeof raw['name'] === 'string' ? raw['name'] : defaultName,
    lastEdit,
    gender,
    optCharKey:
      rawOptCharKey && isCharacterKey(rawOptCharKey)
        ? rawOptCharKey
        : undefined,
  }
}

export class DBMetaEntry extends DataEntry<
  'dbMeta',
  'dbMeta',
  IDBMeta,
  IDBMeta
> {
  constructor(database: ArtCharDatabase) {
    const defaultName = (db: Database) => `Database ${db.storage.getDBIndex()}`
    super(database, 'dbMeta', (db) => defaultDbMeta(defaultName(db)), 'dbMeta')
  }
  override validate(obj: unknown): IDBMeta | undefined {
    return validateDbMeta(obj, `Database ${this.database.storage.getDBIndex()}`)
  }
  override importGOOD(go: IGO & IGOOD, _result: ImportResult): void {
    const data = go[this.dataKey]
    if (data) {
      // Don't copy over lastEdit data
      const { lastEdit, ...rest } = data as IDBMeta
      this.set(rest)
    }
  }
}
