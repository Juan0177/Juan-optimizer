import type { DBStorage } from '@genshin-optimizer/common/database'
import {
  Database,
  getAppStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import {
  compressToB64Gzip,
  compressToB64GzipAsync,
} from '@genshin-optimizer/common/util'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { DBMetaEntry } from './DataEntries/DBMetaEntry'
import { DisplayArchiveEntry } from './DataEntries/DisplayArchiveEntry'
import { DisplayArtifactEntry } from './DataEntries/DisplayArtifactEntry'
import { DisplayCharacterEntry } from './DataEntries/DisplayCharacterEntry'
import { DisplayTeamEntry } from './DataEntries/DisplayTeamEntry'
import { DisplayToolEntry } from './DataEntries/DisplayTool'
import { DisplayWeaponEntry } from './DataEntries/DisplayWeaponEntry'
import { TeamKqmResultsEntry } from './DataEntries/TeamKqmResultsEntry'
import { TeamOptResultsEntry } from './DataEntries/TeamOptResultsEntry'
import { ArtifactDataManager } from './DataManagers/ArtifactDataManager'
import { BuildDataManager } from './DataManagers/BuildDataManager'
import { BuildTcDataManager } from './DataManagers/BuildTcDataManager'
import { CharacterDataManager } from './DataManagers/CharacterDataManager'
import { CharMetaDataManager } from './DataManagers/CharMetaDataManager'
import { GeneratedBuildListDataManager } from './DataManagers/GeneratedBuildListDataManager'
import { OptConfigDataManager } from './DataManagers/OptConfigDataManager'
import { PandoGeneratedBuildListDataManager } from './DataManagers/PandoGeneratedBuildListDataManager'
import { PandoOptConfigDataManager } from './DataManagers/PandoOptConfigDataManager'
import { PandoTeamDataManager } from './DataManagers/PandoTeamDataManager'
import { TeamCharacterDataManager } from './DataManagers/TeamCharacterDataManager'
import { TeamDataManager } from './DataManagers/TeamDataManager'
import { unpackExportedTeams } from './DataManagers/teamExportPack'
import { WeaponDataManager } from './DataManagers/WeaponDataManager'
import type {
  IGO,
  ImportGOODOptions,
  ImportProgressStage,
  ImportResult,
} from './exim'
import { GOSource, newImportResult } from './exim'
import { addNewIds } from './importIds'
import { currentDBVersion, migrate, migrateGOOD } from './migrate'

const YIELD_BUDGET_MS = 12
const yieldToMain = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

const extraSaveTokens = new WeakMap<DBStorage, Map<string, number>>()
function nextExtraSaveToken(storage: DBStorage, key: string): number {
  let map = extraSaveTokens.get(storage)
  if (!map) extraSaveTokens.set(storage, (map = new Map()))
  const next = (map.get(key) ?? 0) + 1
  map.set(key, next)
  return next
}
function isLatestExtraSaveToken(
  storage: DBStorage,
  key: string,
  token: number
): boolean {
  return extraSaveTokens.get(storage)?.get(key) === token
}

function abortError() {
  return new DOMException('Import aborted', 'AbortError')
}

export class ArtCharDatabase extends Database {
  arts: ArtifactDataManager
  chars: CharacterDataManager
  buildTcs: BuildTcDataManager
  weapons: WeaponDataManager
  optConfigs: OptConfigDataManager
  generatedBuildList: GeneratedBuildListDataManager
  charMeta: CharMetaDataManager
  builds: BuildDataManager
  teamChars: TeamCharacterDataManager
  teams: TeamDataManager
  pandoGeneratedBuildList: PandoGeneratedBuildListDataManager
  pandoOptConfigs: PandoOptConfigDataManager
  pandoTeams: PandoTeamDataManager

  dbMeta: DBMetaEntry
  displayWeapon: DisplayWeaponEntry
  displayArtifact: DisplayArtifactEntry
  displayCharacter: DisplayCharacterEntry
  displayArchive: DisplayArchiveEntry
  displayTool: DisplayToolEntry
  displayTeam: DisplayTeamEntry
  /** Each team's last Team Optimize result (not exported) */
  teamOptResults: TeamOptResultsEntry
  /** Each team's last KQM theorycrafting run, for the most recent teams (not exported) */
  teamKqmResults: TeamKqmResultsEntry
  dbIndex: 1 | 2 | 3 | 4
  dbVer: number
  private suppressLastEdit = false
  private lastEditDirty = false

  constructor(dbIndex: 1 | 2 | 3 | 4, storage: DBStorage) {
    super(storage)
    migrate(storage)
    // Transfer non DataManager/DataEntry data from storage
    this.dbIndex = dbIndex
    this.dbVer = storage.getDBVersion()
    this.storage.setDBVersion(this.dbVer)
    this.storage.setDBIndex(this.dbIndex)

    // Handle Datamanagers
    this.chars = new CharacterDataManager(this)

    // Weapons needs to be instantiated after character to check for relations
    this.weapons = new WeaponDataManager(this)

    // Artifacts needs to be instantiated after character to check for relations
    this.arts = new ArtifactDataManager(this)

    this.weapons.ensureEquipments()

    // Depends on arts
    this.generatedBuildList = new GeneratedBuildListDataManager(this)
    // Depends on arts and generatedBuildList
    this.optConfigs = new OptConfigDataManager(this)

    this.buildTcs = new BuildTcDataManager(this)
    this.charMeta = new CharMetaDataManager(this)

    this.builds = new BuildDataManager(this)

    // Depends on builds, buildTcs, and optConfigs
    this.teamChars = new TeamCharacterDataManager(this)

    // Depends on TeamChar
    this.teams = new TeamDataManager(this)

    this.pandoGeneratedBuildList = new PandoGeneratedBuildListDataManager(this)
    this.pandoOptConfigs = new PandoOptConfigDataManager(this)
    this.pandoTeams = new PandoTeamDataManager(this)

    // Handle DataEntries
    this.dbMeta = new DBMetaEntry(this)
    this.displayWeapon = new DisplayWeaponEntry(this)
    this.displayArtifact = new DisplayArtifactEntry(this)
    this.displayCharacter = new DisplayCharacterEntry(this)
    this.displayTool = new DisplayToolEntry(this)
    this.displayTeam = new DisplayTeamEntry(this)
    this.teamOptResults = new TeamOptResultsEntry(this)
    this.teamKqmResults = new TeamKqmResultsEntry(this)
    this.displayArchive = new DisplayArchiveEntry(this)

    // invalidates character when things change.
    const updateLastEdit = () => {
      if (this.suppressLastEdit) {
        this.lastEditDirty = true
        return
      }
      this.dbMeta.set({ lastEdit: Date.now() })
    }

    // IMPORTANT: do not follow changes made to dbMeta,
    // as it would end in infinite loop
    this.chars.followAny(updateLastEdit)
    this.arts.followAny(updateLastEdit)
    this.weapons.followAny(updateLastEdit)
    this.optConfigs.followAny(updateLastEdit)
    this.buildTcs.followAny(updateLastEdit)
    this.charMeta.followAny(updateLastEdit)
    this.builds.followAny(updateLastEdit)
    this.teamChars.followAny(updateLastEdit)
    this.teams.followAny(updateLastEdit)
    this.pandoGeneratedBuildList.followAny(updateLastEdit)
    this.pandoOptConfigs.followAny(updateLastEdit)
    this.pandoTeams.followAny(updateLastEdit)
    this.displayWeapon.follow(updateLastEdit)
    this.displayArtifact.follow(updateLastEdit)
    this.displayCharacter.follow(updateLastEdit)
    this.displayTool.follow(updateLastEdit)
    this.displayTeam.follow(updateLastEdit)
    this.displayArchive.follow(updateLastEdit)
  }
  get dataManagers() {
    // IMPORTANT: it must be chars, weapon, arts in order, to respect import order
    return [
      this.chars,
      this.weapons,
      this.arts,
      this.generatedBuildList,
      this.optConfigs,
      this.buildTcs,
      this.charMeta,
      this.builds,
      this.teamChars,
      this.teams,
      this.pandoGeneratedBuildList,
      this.pandoOptConfigs,
      this.pandoTeams,
    ] as const
  }
  get dataEntries() {
    return [
      this.dbMeta,
      this.displayWeapon,
      this.displayArtifact,
      this.displayCharacter,
      this.displayTool,
      this.displayTeam,
      this.displayArchive,
      this.teamOptResults,
      this.teamKqmResults,
    ] as const
  }

  /**
   * Creates an independent in-memory sandbox copy without re-parsing or re-validating
   * already-frozen entries (only this database's own keys, excluding `extraDatabase_*`).
   */
  clone(): ArtCharDatabase {
    const cloned = new ArtCharDatabase(this.dbIndex, new SandboxStorage())
    const snapshot = this.snapshotStorage()
    cloned.storage.clear()
    for (const [key, value] of snapshot.entries)
      cloned.storage.setString(key, value)
    for (const [key, value] of snapshot.optionalEntries)
      cloned.storage.setString(key, value)
    cloned.dbVer = this.dbVer
    const srcDms = this.dataManagers
    const dstDms = cloned.dataManagers
    for (let i = 0; i < srcDms.length; i++)
      (dstDms[i] as { copyCacheFrom(other: unknown): void }).copyCacheFrom(
        srcDms[i]
      )
    const srcDes = this.dataEntries
    const dstDes = cloned.dataEntries
    for (let i = 0; i < srcDes.length; i++)
      (dstDes[i] as { copyCacheFrom(other: unknown): void }).copyCacheFrom(
        srcDes[i]
      )
    return cloned
  }

  clear() {
    this.suppressLastEdit = true
    this.lastEditDirty = false
    try {
      // Clear dependent managers first so clearing chars/weapons does not re-validate teams/builds.
      const clearOrder = [
        this.pandoTeams,
        this.pandoOptConfigs,
        this.pandoGeneratedBuildList,
        this.teams,
        this.teamChars,
        this.builds,
        this.buildTcs,
        this.charMeta,
        this.optConfigs,
        this.generatedBuildList,
        this.chars,
        this.weapons,
        this.arts,
      ] as const
      for (const dm of clearOrder) dm.clear()
      for (const de of this.dataEntries) de.clear()
    } finally {
      this.suppressLastEdit = false
      this.lastEditDirty = false
    }
  }
  get gender() {
    const gender: GenderKey = this.dbMeta.get().gender ?? 'F'
    return gender
  }
  exportGOOD() {
    const good: Partial<IGO & IGOOD> = {
      format: 'GOOD',
      dbVersion: currentDBVersion,
      source: GOSource,
      version: 3,
    }
    this.dataManagers.map((dm) => dm.exportGOOD(good))
    this.dataEntries.map((de) => de.exportGOOD(good))
    return good as IGO & IGOOD
  }
  importGOOD(
    good: IGOOD & IGO,
    keepWepArtiNotInImport: boolean,
    keepCharNotInImport: boolean,
    ignoreDups: boolean,
    keepEquipped = false
  ): ImportResult {
    // (the teams' packed attack lists back first, for the migrations to see them)
    good = migrateGOOD(unpackExportedTeams(good))
    const source = good.source ?? 'Unknown'
    const result: ImportResult = newImportResult(
      source,
      keepWepArtiNotInImport,
      keepCharNotInImport,
      ignoreDups,
      keepEquipped ? this.wearers() : undefined
    )

    const unfollows = this.followImportResult(result)
    this.suppressLastEdit = true
    this.lastEditDirty = false
    try {
      const [chars, weapons, arts, ...others] = this.dataManagers
      for (const dm of [chars, weapons, arts]) dm.importGOOD(good, result)
      addNewIds(good, this, result.ids)
      for (const dm of others) dm.importGOOD(good, result)
      this.weapons.ensureEquipments()
      // (a build whose weapon the import replaced: its validator gives it one that exists)
      for (const [id, { weaponId }] of this.builds.entries)
        if (!this.weapons.get(weaponId)) this.builds.set(id, {})
      this.dataEntries.map((de) => de.importGOOD(good, result))
      if (this.lastEditDirty) this.dbMeta.set({ lastEdit: Date.now() })
    } finally {
      this.suppressLastEdit = false
      this.lastEditDirty = false
      unfollows.forEach((f) => f())
    }

    return result
  }

  /** Chunked, time-sliced GOOD import that yields to the event loop and reports progress. */
  async importGOODAsync(
    good: IGOOD & IGO,
    keepWepArtiNotInImport: boolean,
    keepCharNotInImport: boolean,
    ignoreDups: boolean,
    options?: ImportGOODOptions
  ): Promise<ImportResult> {
    const signal = options?.signal
    const onProgress = options?.onProgress
    const checkAborted = () => {
      if (signal?.aborted) throw abortError()
    }
    checkAborted()
    good = migrateGOOD(unpackExportedTeams(good))
    const source = good.source ?? 'Unknown'
    const result: ImportResult = newImportResult(
      source,
      keepWepArtiNotInImport,
      keepCharNotInImport,
      ignoreDups,
      options?.keepEquipped ? this.wearers() : undefined
    )

    const countOf = (key: string) => {
      const val = good[key]
      return Array.isArray(val) ? val.length : 0
    }
    const stageWeights: Record<ImportProgressStage, number> = {
      characters: Math.max(1, countOf('characters')),
      weapons: Math.max(1, countOf('weapons')),
      artifacts: Math.max(1, countOf('artifacts') * 2),
      builds: Math.max(
        1,
        countOf('generatedBuildList') +
          countOf('optConfigs') +
          countOf('buildTcs') +
          countOf('charMetas') +
          countOf('builds') +
          countOf('teamchars')
      ),
      teams: Math.max(1, countOf('teams') * 25),
      settings: 5,
    }
    const totalWeight =
      stageWeights.characters +
      stageWeights.weapons +
      stageWeights.artifacts +
      stageWeights.builds +
      stageWeights.teams +
      stageWeights.settings
    let completedWeight = 0
    let sliceStart = performance.now()
    const report = (
      stage: ImportProgressStage,
      current: number,
      total: number
    ) => {
      if (!onProgress) return
      const frac = total > 0 ? Math.min(1, current / total) : 1
      const percent = Math.min(
        100,
        Math.round(
          ((completedWeight + stageWeights[stage] * frac) / totalWeight) * 100
        )
      )
      onProgress({ stage, current, total, percent })
    }
    const makeStep =
      (stage: ImportProgressStage, checkMask = 15) =>
      async (done: number, total: number) => {
        if ((done & checkMask) !== 0 && done < total) return
        checkAborted()
        const now = performance.now()
        if (now - sliceStart >= YIELD_BUDGET_MS) {
          report(stage, done, total)
          await yieldToMain()
          checkAborted()
          sliceStart = performance.now()
        }
      }

    const unfollows = this.followImportResult(result)
    this.suppressLastEdit = true
    this.lastEditDirty = false
    try {
      report('characters', 0, countOf('characters'))
      await this.chars.importGOODAsync(good, result, makeStep('characters', 7))
      completedWeight += stageWeights.characters

      report('weapons', 0, countOf('weapons'))
      await this.weapons.importGOODAsync(good, result, makeStep('weapons', 31))
      completedWeight += stageWeights.weapons

      report('artifacts', 0, countOf('artifacts'))
      await this.arts.importGOODAsync(good, result, makeStep('artifacts', 15))
      completedWeight += stageWeights.artifacts

      addNewIds(good, this, result.ids)
      const buildManagers = [
        this.generatedBuildList,
        this.optConfigs,
        this.buildTcs,
        this.charMeta,
        this.builds,
        this.teamChars,
      ] as const
      const buildTotal = buildManagers.reduce(
        (acc, dm) => acc + countOf(dm.dataKey),
        0
      )
      let buildOffset = 0
      report('builds', 0, buildTotal)
      const buildStep = makeStep('builds', 15)
      for (const dm of buildManagers) {
        const len = countOf(dm.dataKey)
        await dm.importGOODAsync(good, result, (done) =>
          buildStep(buildOffset + done, buildTotal)
        )
        buildOffset += len
      }
      completedWeight += stageWeights.builds

      report('teams', 0, countOf('teams'))
      await this.teams.importGOODAsync(good, result, makeStep('teams', 0))
      await this.pandoGeneratedBuildList.importGOODAsync(good, result)
      await this.pandoOptConfigs.importGOODAsync(good, result)
      await this.pandoTeams.importGOODAsync(good, result)
      completedWeight += stageWeights.teams

      checkAborted()
      report('settings', 0, 1)
      this.weapons.ensureEquipments()
      for (const [id, { weaponId }] of this.builds.entries)
        if (!this.weapons.get(weaponId)) this.builds.set(id, {})
      for (const de of this.dataEntries) de.importGOOD(good, result)
      if (this.lastEditDirty) this.dbMeta.set({ lastEdit: Date.now() })
      completedWeight += stageWeights.settings
      report('settings', 1, 1)
    } finally {
      this.suppressLastEdit = false
      this.lastEditDirty = false
      unfollows.forEach((f) => f())
    }

    return result
  }

  private wearers() {
    return new Set(this.chars.keys.map(charKeyToLocCharKey))
  }

  private followImportResult(result: ImportResult) {
    return [
      this.chars.followAny((key, reason, value) => {
        const arr = result.characters[reason]
        const ind = arr.findIndex((c) => c?.key === key)
        if (ind < 0) arr.push(value)
        else arr[ind] = value
      }),
      this.arts.followAny((_key, reason, value) =>
        result.artifacts[reason].push(value)
      ),
      this.weapons.followAny((_key, reason, value) =>
        result.weapons[reason].push(value)
      ),
    ]
  }

  /** Serialized storage entries owned by this database, reusing existing strings when present. */
  private snapshotStorage(): {
    entries: Map<string, string>
    optionalEntries: Map<string, string>
  } {
    const entries = new Map<string, string>()
    for (const dm of this.dataManagers) {
      for (const [k, v] of Object.entries(dm.data)) {
        if (v === undefined) continue
        const storageKey = dm.toStorageKey(k as never)
        const existing = this.storage.getString(storageKey)
        entries.set(
          storageKey,
          existing ?? String(JSON.stringify(dm.deCache(v as never)))
        )
      }
    }
    for (const de of this.dataEntries) {
      const storageKey = de.toStorageKey()
      const existing = this.storage.getString(storageKey)
      entries.set(
        storageKey,
        existing ?? String(JSON.stringify(de.deCache(de.data as never)))
      )
    }
    entries.set(this.storage.dbVersionKey, String(this.dbVer))
    entries.set(this.storage.dbIndexKey, String(this.dbIndex))
    const optionalEntries = new Map<string, string>()
    this.teamOptResults.collectPackedEntries(optionalEntries)
    this.teamKqmResults.collectPackedEntries(optionalEntries)
    return { entries, optionalEntries }
  }

  private ownedStorageKeys(): Set<string> {
    const keys = new Set<string>()
    for (const dm of this.dataManagers) {
      for (const k in dm.data) keys.add(dm.toStorageKey(k as never))
    }
    for (const de of this.dataEntries) keys.add(de.toStorageKey())
    this.teamOptResults.collectPackedKeys(keys)
    this.teamKqmResults.collectPackedKeys(keys)
    return keys
  }

  private writeSnapshot(
    target: DBStorage,
    snapshot: {
      entries: Map<string, string>
      optionalEntries: Map<string, string>
    },
    previousKeys: Set<string>
  ) {
    const { entries, optionalEntries } = snapshot
    for (const key of previousKeys)
      if (!entries.has(key) && !optionalEntries.has(key)) target.remove(key)
    for (const [key, value] of entries) target.setString(key, value)
    for (const [key, value] of optionalEntries) {
      try {
        target.setString(key, value)
      } catch (e) {
        // Cached team optimization/KQM runs are expendable when localStorage is full.
        if (!(e instanceof DOMException)) throw e
      }
    }
  }

  clearStorage() {
    this.dataManagers.map((dm) => dm.clearStorage())
    this.dataEntries.map((de) => de.clearStorage())
  }
  saveStorage() {
    this.dataManagers.map((dm) => dm.saveStorage())
    this.dataEntries.map((de) => de.saveStorage())
    this.storage.setDBVersion(this.dbVer)
    this.storage.setDBIndex(this.dbIndex)
  }
  swapStorage(other: ArtCharDatabase) {
    const thisSnapshot = this.snapshotStorage()
    const otherSnapshot = other.snapshotStorage()
    const thisKeys = this.ownedStorageKeys()
    const otherKeys = other.ownedStorageKeys()
    const thisStorage = this.storage
    const otherStorage = other.storage

    try {
      this.writeSnapshot(otherStorage, thisSnapshot, otherKeys)
    } catch (e) {
      for (const key of thisSnapshot.entries.keys()) otherStorage.remove(key)
      for (const key of thisSnapshot.optionalEntries.keys())
        otherStorage.remove(key)
      try {
        other.saveStorage()
      } catch {
        // best-effort rollback
      }
      throw e
    }
    try {
      this.writeSnapshot(thisStorage, otherSnapshot, thisKeys)
    } catch (e) {
      for (const key of otherSnapshot.entries.keys()) thisStorage.remove(key)
      for (const key of otherSnapshot.optionalEntries.keys())
        thisStorage.remove(key)
      try {
        this.saveStorage()
      } catch {
        // best-effort rollback
      }
      for (const key of thisSnapshot.entries.keys()) otherStorage.remove(key)
      for (const key of thisSnapshot.optionalEntries.keys())
        otherStorage.remove(key)
      try {
        other.saveStorage()
      } catch {
        // best-effort rollback
      }
      throw e
    }
    this.storage = otherStorage
    other.storage = thisStorage
  }
  /** Takes over `other`'s storage in place without re-writing the discarded database back out. */
  takeStorageFrom(other: ArtCharDatabase) {
    const thisSnapshot = this.snapshotStorage()
    const otherKeys = other.ownedStorageKeys()
    const targetStorage = other.storage
    try {
      this.writeSnapshot(targetStorage, thisSnapshot, otherKeys)
    } catch (e) {
      for (const key of thisSnapshot.entries.keys()) targetStorage.remove(key)
      for (const key of thisSnapshot.optionalEntries.keys())
        targetStorage.remove(key)
      try {
        other.saveStorage()
      } catch {
        // best-effort rollback
      }
      throw e
    }
    this.storage = targetStorage
    other.storage = new SandboxStorage()
  }
  override tidy() {
    return this.teams.tidy()
  }
  override toExtraLocalDB() {
    const appStorage = getAppStorage()
    const key = `extraDatabase_${this.dbIndex}`
    nextExtraSaveToken(appStorage, key)
    const { entries, optionalEntries } = this.snapshotStorage()
    appStorage.setString(
      key,
      compressToB64Gzip(Object.fromEntries([...entries, ...optionalEntries]))
    )
  }
  override async toExtraLocalDBAsync(): Promise<void> {
    const appStorage = getAppStorage()
    const key = `extraDatabase_${this.dbIndex}`
    const token = nextExtraSaveToken(appStorage, key)
    const { entries, optionalEntries } = this.snapshotStorage()
    const snapshotObj = Object.fromEntries([...entries, ...optionalEntries])
    const compressed = await compressToB64GzipAsync(snapshotObj)
    if (!isLatestExtraSaveToken(appStorage, key, token)) return
    appStorage.setString(key, compressed)
  }
}
