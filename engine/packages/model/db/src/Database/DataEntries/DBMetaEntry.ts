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
  /** The upload's options as last used on this database (absent: all at their defaults) */
  importOptions?: DBImportOptions
}

const importOptionKeys = [
  /** Every piece of the file is added as new */
  'ignoreDups',
  /** Gear the file does not have is always kept (else unless the file looks partial) */
  'keepGear',
  /** Characters the file does not have are removed */
  'deleteChars',
  /** Gear stays on whoever wears it here */
  'keepEquipped',
] as const
export type DBImportOptions = {
  [key in (typeof importOptionKeys)[number]]?: true
}

function parseImportOptions(obj: unknown): DBImportOptions | undefined {
  if (typeof obj !== 'object' || obj === null) return undefined
  const on = importOptionKeys.filter(
    (key) => (obj as Record<string, unknown>)[key] === true
  )
  return on.length
    ? Object.fromEntries(on.map((key) => [key, true]))
    : undefined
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
  const importOptions = parseImportOptions(raw['importOptions'])
  return {
    name: typeof raw['name'] === 'string' ? raw['name'] : defaultName,
    lastEdit,
    gender,
    optCharKey:
      rawOptCharKey && isCharacterKey(rawOptCharKey)
        ? rawOptCharKey
        : undefined,
    ...(importOptions && { importOptions }),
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
      // (the last edit and the upload's options are this database's own)
      const { lastEdit, importOptions, ...rest } = data as IDBMeta
      this.set(rest)
    }
  }
}
