import type { LocationCharacterKey } from '@genshin-optimizer/gi/consts'
import type { IArtifact, ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import type { OptConfig } from './DataManagers/OptConfigDataManager'

export const GOSource = 'Genshin Optimizer' as const

function newMergeCounter<T>(): MergeResultCounter<T> {
  return {
    import: 0,
    invalid: [],
    new: [],
    update: [],
    unchanged: [],
    upgraded: [],
    changed: [],
    remove: [],
    kept: [],
    notInImport: 0,
    beforeMerge: 0,
  }
}
function newImportCounter(): ImportResultCounter {
  return {
    import: 0,
    beforeImport: 0,
    new: 0,
    changed: 0,
    unchanged: 0,
  }
}

export function newImportResult(
  source: string,
  keepWepArtiNotInImport: boolean,
  keepCharNotInImport: boolean,
  ignoreDups: boolean,
  charsBefore?: ReadonlySet<LocationCharacterKey>
): ImportResult {
  return {
    type: 'GOOD',
    source,
    artifacts: newMergeCounter(),
    weapons: newMergeCounter(),
    characters: newMergeCounter(),
    builds: newImportCounter(),
    buildTcs: newImportCounter(),
    teams: newImportCounter(),
    teamChars: newImportCounter(),
    keepWepArtiNotInImport,
    keepCharNotInImport,
    ignoreDups,
    ids: new Map(),
    ...(charsBefore && { charsBefore }),
  }
}
export type IGO = {
  dbVersion: number
  source: typeof GOSource
  buildSettings?: Array<OptConfig & { id: string }>
  [gokey: string]: unknown
}

export type ImportResultCounter = {
  import: number // total # in file
  beforeImport: number
  new: number
  changed: number // The one here became what the file has
  unchanged: number
}

export type MergeResultCounter<T> = {
  import: number // total # in file
  new: T[]
  update: T[] // Use new object
  unchanged: T[] // Use new object
  upgraded: T[]
  changed: T[] // The one here became what the file has
  remove: T[]
  invalid: T[]
  kept: T[] // Here, not in the file, and not removed for it
  notInImport: number // How many are `kept`
  beforeMerge: number
}

export type ImportProgressStage =
  | 'characters'
  | 'weapons'
  | 'artifacts'
  | 'builds'
  | 'teams'
  | 'settings'

export interface ImportProgress {
  stage: ImportProgressStage
  current: number
  total: number
  percent: number
}

export interface ImportGOODOptions {
  signal?: AbortSignal
  onProgress?: (progress: ImportProgress) => void
  /** Gear stays on whoever wears it here (the file tells it only of characters it adds) */
  keepEquipped?: boolean
}

export type ImportResult = {
  type: 'GOOD'
  source: string
  artifacts: MergeResultCounter<IArtifact>
  weapons: MergeResultCounter<IWeapon>
  characters: MergeResultCounter<ICharacter>
  builds: ImportResultCounter
  buildTcs: ImportResultCounter
  teams: ImportResultCounter
  teamChars: ImportResultCounter
  keepWepArtiNotInImport: boolean
  keepCharNotInImport: boolean
  ignoreDups: boolean
  /** The file's entries that go by another id here: the file's id to this one */
  ids: Map<string, string>
  /** What is equipped here stays: the characters here before the import */
  charsBefore?: ReadonlySet<LocationCharacterKey>
}
