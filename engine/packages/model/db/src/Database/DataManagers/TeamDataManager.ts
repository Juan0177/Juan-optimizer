import {
  deepClone,
  keepSame,
  objKeyMap,
  objMap,
  range,
} from '@genshin-optimizer/common/util'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allCharacterKeys,
  allElementWithPhyKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import type { EleEnemyResKey } from '@genshin-optimizer/gi/keymap'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataManager } from '../DataManager'
import type { IGO, ImportResult } from '../exim'
import type { ICachedArtifact } from './ArtifactDataManager'
import type {
  ArtifactData,
  BuildTypeKey,
  LoadoutDataExportSetting,
  LoadoutDatum,
  RotationDocumentField,
  Team,
} from './Team'
import {
  buildTypeKeys,
  rotationDocumentFields,
  validateRotationDocuments,
} from './Team'
import {
  isInnateAura,
  MAX_ENEMY_HP,
  validateCustomEnemy,
  validateFightSettings,
} from './TeamEnemy'
import {
  teamBuildSaveSchema,
  teamEquipmentUndoSchema,
} from './TeamEquipmentUndo'
import { migrateLegacyRotations } from './TeamRotationMigration'
import { keepOnField, membersAttacksOnly } from './teamAttacks'
import { packTeamAttacks, unpackTeamAttacks } from './teamExportPack'
import {
  hasTeamContentChanged,
  validateBuffsByHand,
  validateImportedFrom,
  validateVersionCons,
} from './teamFields'
import type { ImportedLoadouts } from './teamLoadouts'
import {
  fillFirstPlace,
  followBuild,
  importedLoadoutData,
  isolatedLoadoutData,
  loadoutArtifactData,
  slotCompare,
  slotPreviousBuild,
} from './teamLoadouts'
import { validateTeamOpt, validateTeamOptFrom } from './teamOptSchema'
import {
  isWide,
  narrow,
  openedTeam,
  parsedJson,
  savedAs,
  settingsMayHave,
  splitTeamText,
  teamText,
  tidyNextTeam,
} from './teamText'
import type { ICachedWeapon } from './WeaponDataManager'
import { defaultInitialWeapon } from './WeaponDataManager'

/** A file's versions beyond these are not added (no family comes near) */
const MAX_IMPORTED_VERSIONS = 200

export class TeamDataManager extends DataManager<
  string,
  'teams',
  Team,
  Team,
  ArtCharDatabase
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'teams')
    for (const key of this.database.storage.keys)
      if (key.startsWith('team_') && !this.open(key))
        this.database.storage.remove(key)
  }
  /** Teams that an older version saved in another form than `teamText` */
  private untidy: string[] = []
  /** Opens a saved team: its settings are left as text, and one still as it was is not saved again */
  private open(key: string): boolean {
    const text = this.database.storage.getString(key) ?? ''
    const { fields, settings, isMarked } = splitTeamText(text)
    const saved = parsedJson(fields)
    const team = saved ? this.validate(saved, key) : undefined
    if (!team) return this.set(key, {})
    const opened = openedTeam(
      this.toCache(team, key)!,
      settings,
      this.members(team)
    )
    this.hold(key, opened)
    if (narrow(JSON.stringify(team)) !== narrow(fields))
      this.saveStorageEntry(key, opened)
    else if (!isMarked || isWide(text)) this.untidy.push(key)
    return true
  }
  /** Puts the next untidy team into today's form (some work: when idle); false: none is left */
  tidy() {
    return tidyNextTeam(this.database.storage, this.untidy, (key) =>
      this.get(key)
    )
  }
  /**
   * A change copies all of a team, its thousands of attacks too: what it left as it was stays the
   * same objects, for whoever shows only that part
   */
  override setCached(key: string, team: Team) {
    super.setCached(key, keepSame(this.data[key], team))
  }
  override saveStorageEntry(key: string, team: Team) {
    const text = teamText(team)
    this.database.storage.setString(this.toStorageKey(key), text)
    savedAs(team, text)
  }
  private members({ loadoutData }: Pick<Team, 'loadoutData'>) {
    return loadoutData.flatMap((datum) =>
      datum ? [this.database.teamChars.get(datum.teamCharId)!.key] : []
    )
  }
  /**
   * The boss a team's KQM tab has of its own. Settings that name none are not read for it: every
   * team is asked as the app opens, and what is read of a team stays in memory
   */
  kqmBoss(teamId: string) {
    const team = this.get(teamId)
    if (!team || !settingsMayHave(team, '"enemyPreset":"')) return undefined
    const enemy = team.teamOpt?.kqm?.enemy
    return enemy?.enemyPreset ? enemy : undefined
  }
  /** "Team N": the first number from (team count + 1) that no team is named with yet */
  newName() {
    const names = new Set(this.values.map((team) => team.name))
    let num = this.values.length + 1
    while (names.has(`Team ${num}`)) num++
    return `Team ${num}`
  }
  /** `byItself`: a change the app makes (`initializeSettings`): no edit of the team */
  override validate(
    obj: unknown,
    key = '',
    byItself = false
  ): Team | undefined {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined
    let {
      name,
      description,
      enemyOverride,
      conditional,
      loadoutData,
      lastEdit,
    } = obj as Team
    if (typeof name !== 'string') name = this.newName()
    if (typeof description !== 'string') description = ''
    // validate enemyOverride
    if (
      !enemyOverride ||
      typeof enemyOverride !== 'object' ||
      Array.isArray(enemyOverride)
    )
      enemyOverride = {}
    else enemyOverride = { ...enemyOverride }

    if (typeof enemyOverride.enemyLevel !== 'number')
      enemyOverride.enemyLevel = 100

    if (typeof enemyOverride.enemyDefRed_ !== 'number')
      enemyOverride.enemyDefRed_ = 0

    if (typeof enemyOverride.enemyDefIgn_ !== 'number')
      enemyOverride.enemyDefIgn_ = 0

    allElementWithPhyKeys.map((ele) => {
      const key = `${ele}_enemyRes_` as EleEnemyResKey
      if (typeof enemyOverride[key] !== 'number') enemyOverride[key] = 10
    })

    const conditions = (value: object | undefined) =>
      Object.fromEntries(
        Object.entries(value ?? {}).filter(([, v]) => typeof v === 'string')
      )
    conditional = {
      resonance: conditions(conditional?.resonance),
      reaction: conditions(conditional?.reaction),
    }
    // validate teamCharIds
    if (!Array.isArray(loadoutData))
      loadoutData = range(0, 3).map(() => undefined)

    // (what the team held before this change: a member moving onto a theorycraft build remembers it)
    const before = key ? this.get(key)?.loadoutData : undefined
    loadoutData = range(0, 3).map((ind) => {
      const loadoutDatum = loadoutData[ind]
      if (!loadoutDatum || typeof loadoutDatum !== 'object') return undefined
      const { teamCharId } = loadoutDatum
      let { buildType, buildId, buildTcId } = loadoutDatum
      const teamChar = this.database.teamChars.get(teamCharId)
      if (!teamChar) return undefined

      if (!buildTypeKeys.includes(buildType)) buildType = 'equipped'
      const build = this.database.builds.get(buildId)
      if (
        typeof buildId !== 'string' ||
        !build ||
        build.characterKey !== teamChar.key
      )
        buildId = ''

      const buildTc = this.database.buildTcs.get(buildTcId)
      if (
        typeof buildTcId !== 'string' ||
        !buildTc ||
        buildTc.characterKey !== teamChar.key
      )
        buildTcId = ''

      if (
        (!buildId && !buildTcId) ||
        (buildType === 'real' && !buildId) ||
        (buildType === 'tc' && !buildTcId)
      )
        buildType = 'equipped'

      const previousBuild =
        buildType === 'tc'
          ? slotPreviousBuild(this.database, loadoutDatum, before, teamChar.key)
          : undefined

      return {
        teamCharId,
        buildType,
        buildId,
        buildTcId,
        ...slotCompare(this.database, loadoutDatum, teamChar.key),
        ...(previousBuild && { previousBuild }),
      } as LoadoutDatum
    })

    fillFirstPlace(loadoutData)

    if (typeof lastEdit !== 'number') lastEdit = Date.now()

    // optional: a team without Team Optimize settings stays without the field.
    // Reuse the previous validated (frozen) `teamOpt` when unchanged so unrelated team writes
    // (e.g. saving builds, renaming, editing enemy) skip re-parsing attacks and keep its reference.
    const previous = this.get(key)
    const rawTeamOpt = (obj as Team).teamOpt
    const settings = previous?.teamOpt
      ? validateTeamOptFrom(rawTeamOpt, previous.teamOpt)
      : validateTeamOpt(rawTeamOpt)
    // (a member who left the team takes its attacks along; a team written before its members, as
    // `import` validates it first, keeps them)
    const members = this.members({ loadoutData })
    const teamOpt =
      settings && members.length
        ? membersAttacksOnly(settings, members)
        : settings
    const {
      enemyPreset,
      enemyHp,
      versionOf,
      versionCons,
      showInTeams,
      importedFrom,
      freezeImmune,
      innateAura,
    } = obj as Team
    const fightSettings = validateFightSettings((obj as Team).fightSettings)
    const customEnemy = validateCustomEnemy((obj as Team).customEnemy)

    const validated: Team = {
      name,
      description,
      enemyOverride,
      conditional,
      loadoutData,
      lastEdit,
      ...(teamOpt ? { teamOpt } : {}),
      ...(typeof enemyPreset === 'string' &&
      enemyPreset.length > 0 &&
      enemyPreset.length <= 64
        ? { enemyPreset }
        : {}),
      ...(typeof enemyHp === 'number' &&
      Number.isFinite(enemyHp) &&
      enemyHp >= 1 &&
      enemyHp <= MAX_ENEMY_HP
        ? { enemyHp: Math.round(enemyHp) }
        : {}),
      ...(fightSettings ? { fightSettings } : {}),
      ...(typeof freezeImmune === 'boolean' ? { freezeImmune } : {}),
      ...(isInnateAura(innateAura) ? { innateAura } : {}),
      ...(customEnemy ? { customEnemy } : {}),
      ...(typeof versionOf === 'string' &&
      versionOf.startsWith('team_') &&
      versionOf.length <= 64 &&
      versionOf !== key
        ? { versionOf }
        : {}),
    }
    if (validated.versionOf && showInTeams === true)
      validated.showInTeams = true
    const imported = validateImportedFrom(importedFrom)
    if (imported) validated.importedFrom = imported
    const cons = validated.versionOf && validateVersionCons(versionCons)
    if (cons) validated.versionCons = cons
    const buffsByHand = validateBuffsByHand((obj as Team).buffsByHand, members)
    if (buffsByHand) validated.buffsByHand = buffsByHand
    const equipmentUndo = teamEquipmentUndoSchema.safeParse(
      (obj as Team).equipmentUndo
    )
    if (equipmentUndo.success) validated.equipmentUndo = equipmentUndo.data
    const savedOptimization = teamBuildSaveSchema.safeParse(
      (obj as Team).savedOptimization
    )
    if (savedOptimization.success)
      validated.savedOptimization = savedOptimization.data
    const rotationDocuments = validateRotationDocuments(
      (obj as Team).rotationDocuments
    )
    if (Object.keys(rotationDocuments).length)
      validated.rotationDocuments = rotationDocuments
    if (
      previous &&
      !byItself &&
      previous.lastEdit === lastEdit &&
      hasTeamContentChanged(
        this.deCache(previous) as Team & { id?: string },
        validated
      )
    )
      validated.lastEdit = Date.now()
    return validated
  }

  /**
   * Saves what the app fills in by itself (a tab's defaults on its first opening, a rotation played
   * again) without recording a user edit
   */
  initializeSettings(teamId: string, update: (team: Team) => void) {
    const current = this.get(teamId)
    if (!current) return
    const next = structuredClone(this.deCache(current))
    update(next)
    const validated = this.validate(next, teamId, true)
    const cached = validated && this.toCache(validated, teamId)
    if (cached) this.setCached(teamId, cached)
  }

  /**
   * Puts a team's members in another order: `order[i]` is the place that the one at `i` had. That
   * is all it changes: the same member stays on the field (`keepOnField`), and it is no edit (a
   * list by last edit leaves the team where it is). False when `order` is not one of its places
   */
  moveMembers(teamId: string, order: readonly number[]): boolean {
    const team = this.get(teamId)
    const places = team?.loadoutData
    if (
      places?.length !== order.length ||
      !places.every((_, place) => order.includes(place))
    )
      return false
    const loadoutData = order.map((place) => places[place])
    fillFirstPlace(loadoutData)
    // (all valid already: the settings stay the same object, with their thousands of attacks)
    this.setCached(teamId, {
      ...team!,
      loadoutData,
      ...(team!.teamOpt && {
        teamOpt: keepOnField(
          team!.teamOpt,
          this.members(team!),
          this.members({ loadoutData })
        ),
      }),
    })
    return true
  }

  getRotationField(rotationId: string, field: RotationDocumentField) {
    const kqm = rotationId.endsWith('_kqm')
    const teamId = kqm ? rotationId.slice(0, -4) : rotationId
    return this.get(teamId)?.rotationDocuments?.[kqm ? 'kqm' : 'inventory']?.[
      field
    ]
  }

  setRotationField(
    rotationId: string,
    field: RotationDocumentField,
    value: string | null
  ) {
    this.setRotationFields(rotationId, { [field]: value })
  }

  /** Save a rotation edit in one pass through team validation and persistence. */
  setRotationFields(
    rotationId: string,
    fields: Partial<Record<RotationDocumentField, string | null>>
  ) {
    const kqm = rotationId.endsWith('_kqm')
    const teamId = kqm ? rotationId.slice(0, -4) : rotationId
    const mode = kqm ? 'kqm' : 'inventory'
    const team = this.get(teamId)
    if (!team) return
    const before = team.rotationDocuments?.[mode]
    const changed = rotationDocumentFields.filter(
      (field) =>
        fields[field] !== undefined &&
        (fields[field] ?? undefined) !== before?.[field]
    )
    if (!changed.length) return
    const next = { ...before }
    for (const field of changed) {
      const value = fields[field]
      if (value == null) delete next[field]
      else next[field] = value
    }
    this.set(teamId, (team) => {
      const documents = (team.rotationDocuments ??= {})
      documents[mode] = next
    })
  }

  /** Stage old rotations and report which source entries are ready to delete after saving. */
  migrateLocalRotations(
    storage: Storage,
    others: () => readonly TeamDataManager[] = () => []
  ) {
    return migrateLegacyRotations(storage, this, others)
  }

  override remove(key: string, notify = true) {
    const removed = super.remove(key, notify)
    if (removed) {
      this.database.teamOptResults?.setRun(key, undefined)
      this.database.teamOptResults?.setCurrent(key, undefined)
      this.database.teamKqmResults?.setRun(key, undefined)
      this.database.teamKqmResults?.setSummary(key, undefined)
      // (its versions stay, as teams of their own)
      for (const id of this.keys)
        if (this.get(id)?.versionOf === key)
          this.set(id, (team) => {
            delete team.versionOf
            delete team.showInTeams
          })
    }
    return removed
  }
  /** True when this team is a version whose original exists and is not pinned to the Teams tab */
  isHiddenVersion(teamId: string): boolean {
    const team = this.get(teamId)
    return !!(team?.versionOf && this.get(team.versionOf) && !team.showInTeams)
  }
  new(value: Partial<Team> = {}): string {
    const id = this.generateKey()
    return this.set(id, value) ? id : ''
  }
  override clear(): void {
    this.database.teamOptResults?.clear()
    this.database.teamKqmResults?.clear()
    for (const key in this.data) super.remove(key)
  }

  /** A copy of the team; `isolateLoadouts`: on copies of its loadouts (a KQM version shares them) */
  duplicate(
    teamId: string,
    { isolateLoadouts = false }: { isolateLoadouts?: boolean } = {}
  ): string {
    const teamRaw = this.database.teams.get(teamId)
    if (!teamRaw) return ''
    const team = deepClone(teamRaw)
    team.name = `${team.name} (duplicated)`
    team.lastEdit = Date.now()
    delete team.equipmentUndo
    delete team.savedOptimization
    for (const document of Object.values(team.rotationDocuments ?? {}))
      delete document.Draft
    if (isolateLoadouts)
      team.loadoutData = isolatedLoadoutData(this.database, team.loadoutData)
    return this.new(team)
  }
  /** `versions`: its versions that go along, each with what its members take */
  export(
    teamId: string,
    loadoutDataExportSetting: LoadoutDataExportSetting,
    versions: { teamId: string; settings: LoadoutDataExportSetting }[] = []
  ): object {
    const team = this.database.teams.get(teamId)
    if (!team) return {}
    const {
      loadoutData,
      rotationDocuments,
      equipmentUndo: _undo,
      savedOptimization: _savedOptimization,
      // (an id of this database's: a team exported alone is not a version)
      versionOf: _versionOf,
      versionCons: _versionCons,
      showInTeams: _showInTeams,
      ...rest
    } = this.deCache(team)
    const documents = deepClone(rotationDocuments ?? {})
    for (const document of Object.values(documents)) delete document.Draft
    return {
      teamExportVersion: 2,
      rotationDocuments: documents,
      ...rest,
      loadoutData: loadoutData.map(
        (loadoutData, i) =>
          loadoutData?.teamCharId &&
          this.database.teamChars.export(
            loadoutData?.teamCharId,
            loadoutDataExportSetting[i],
            loadoutData
          )
      ),
      ...(versions.length && {
        versions: versions.flatMap((version) => {
          const { versionCons, showInTeams } = this.get(version.teamId) ?? {}
          const exported = this.export(version.teamId, version.settings)
          return 'loadoutData' in exported
            ? [
                {
                  ...exported,
                  ...(versionCons && { versionCons }),
                  ...(showInTeams && { showInTeams }),
                },
              ]
            : []
        }),
      }),
    }
  }
  /** An exported team as a new one, with the versions that came along: its id, or '' */
  import(data: unknown): string {
    const family: ImportedLoadouts = new Map()
    const teamId = this.importOne(data, family)
    const versions = teamId && (data as { versions?: unknown }).versions
    if (Array.isArray(versions))
      for (const version of versions.slice(0, MAX_IMPORTED_VERSIONS))
        this.importOne(version, family, teamId)
    return teamId
  }
  private importOne(
    data: unknown,
    family: ImportedLoadouts,
    versionOf?: string
  ): string {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ''
    const { loadoutData, ...rest } = structuredClone(
      unpackTeamAttacks(data)
    ) as Omit<Partial<Team>, 'loadoutData'> & {
      loadoutData?: unknown
      teamExportVersion?: number
    }
    if (
      !Array.isArray(loadoutData) ||
      loadoutData.length > 4 ||
      (rest.teamExportVersion !== undefined && rest.teamExportVersion !== 2)
    )
      return ''
    const roster = new Set<CharacterKey>()
    for (const entry of loadoutData) {
      if (entry == null) continue
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ''
      const { key, customMultiTargets, buildTcs, optConfig } = entry
      if (
        !allCharacterKeys.includes(key) ||
        roster.has(key) ||
        (customMultiTargets != null && !Array.isArray(customMultiTargets)) ||
        (buildTcs != null &&
          (!Array.isArray(buildTcs) ||
            buildTcs.some(
              (build) =>
                !build ||
                typeof build !== 'object' ||
                Array.isArray(build) ||
                !this.database.buildTcs.validate({
                  ...build,
                  characterKey: key,
                })
            ))) ||
        (optConfig != null &&
          (typeof optConfig !== 'object' || Array.isArray(optConfig)))
      )
        return ''
      roster.add(key)
    }
    // Validate the team itself before importing its loadouts, which create database records.
    const team = this.validate(
      {
        ...rest,
        equipmentUndo: undefined,
        savedOptimization: undefined,
        versionOf: undefined,
        versionCons: undefined,
        showInTeams: undefined,
        loadoutData: [],
      },
      ''
    )
    if (!team) return ''
    const imported = importedLoadoutData(this.database, loadoutData, family)
    const name = typeof rest.name === 'string' ? rest.name : team.name
    return this.new({
      ...team,
      ...(versionOf
        ? {
            name,
            versionOf,
            versionCons: rest.versionCons,
            showInTeams: rest.showInTeams,
          }
        : { name: `${name} (Imported)` }),
      lastEdit: Date.now(),
      loadoutData: imported.loadoutData,
      // (members on the exporter's builds: Team optimize offers each the player's own gear)
      ...(imported.onImported && !team.importedFrom
        ? { importedFrom: {} }
        : {}),
    })
  }
  // (each team's attack lists packed: most of an export otherwise)
  override exportGOOD(go: Partial<IGOOD & IGO>) {
    super.exportGOOD(go)
    const teams = go[this.dataKey]
    if (Array.isArray(teams)) go[this.dataKey] = teams.map(packTeamAttacks)
  }
  protected override importCounter(result: ImportResult) {
    return result.teams
  }

  getActiveTeamChar(teamId: string) {
    const team = this.database.teams.get(teamId)
    const teamCharId = team?.loadoutData[0]?.teamCharId
    return this.database.teamChars.get(teamCharId)
  }

  /**
   *
   * @param teamCharId
   */
  getLoadoutWeaponId({
    buildType,
    buildId,
    teamCharId,
  }: LoadoutDatum): string | undefined {
    return this.#getWeaponId(teamCharId, buildType, buildId)
  }

  getEditWeaponId(buildToEdit: string, teamCharId: string): string | undefined {
    const editType = buildToEdit === 'equipped' ? 'equipped' : 'real'
    return this.#getWeaponId(teamCharId, editType, buildToEdit)
  }

  #getWeaponId(
    teamCharId: string,
    buildType: BuildTypeKey,
    buildId: string
  ): string | undefined {
    const teamChar = this.database.teamChars.get(teamCharId)
    if (!teamChar) return undefined
    const { key: characterKey } = teamChar
    switch (buildType) {
      case 'equipped': {
        const char = this.database.chars.get(characterKey)
        if (!char) return undefined
        return char.equippedWeapon
      }
      case 'real': {
        const build = this.database.builds.get(buildId)
        if (!build) return undefined
        return build.weaponId
      }
    }
    return undefined
  }

  /**
   *
   * @param teamCharId
   * @returns a ICached weapon, because in WR a lack of a weapon can have strange effects
   */
  getLoadoutWeapon(loadoutDatum: LoadoutDatum): ICachedWeapon {
    const { buildType, buildTcId, teamCharId } = loadoutDatum
    const teamChar = this.database.teamChars.get(teamCharId)
    if (!teamChar) return defaultInitialWeapon()
    if (buildType === 'tc') {
      const buildTc = this.database.buildTcs.get(buildTcId)
      if (!buildTc) return defaultInitialWeapon()
      return {
        ...buildTc.weapon,
        location: charKeyToLocCharKey(teamChar.key),
        lock: false,
        id: 'invalid',
      }
    }
    return (
      this.database.weapons.get(this.getLoadoutWeaponId(loadoutDatum)) ??
      defaultInitialWeapon()
    )
  }
  getLoadoutDatum(teamId: string, teamCharId: string) {
    const team = this.get(teamId)
    if (!team) return undefined
    return team.loadoutData.find(
      (loadoutDatum) => loadoutDatum?.teamCharId === teamCharId
    )
  }
  setLoadoutDatum(
    teamId: string,
    teamCharId: string,
    data: Partial<LoadoutDatum>
  ) {
    this.set(teamId, (team) => {
      const loadoutDataInd = team.loadoutData.findIndex(
        (loadoutDatum) => loadoutDatum && loadoutDatum.teamCharId === teamCharId
      )
      if (loadoutDataInd < 0) return

      team.loadoutData[loadoutDataInd]! = {
        ...team.loadoutData[loadoutDataInd]!,
        ...data,
      }
    })
  }

  /**
   * Note: this doesnt return any artifacts(all undefined) when the current teamchar is using a TC Build.
   */
  getLoadoutArtifactIds({
    buildType,
    buildId,
    teamCharId,
  }: LoadoutDatum): Record<ArtifactSlotKey, string | undefined> {
    return this.#getArtifactIds(teamCharId, buildType, buildId)
  }

  getEditArtifactIds(
    buildToEdit: string | 'equipped',
    teamCharId: string
  ): Record<ArtifactSlotKey, string | undefined> {
    const editType = buildToEdit === 'equipped' ? 'equipped' : 'real'
    return this.#getArtifactIds(teamCharId, editType, buildToEdit)
  }

  #getArtifactIds(
    teamCharId: string,
    buildType: BuildTypeKey,
    buildId: string
  ): Record<ArtifactSlotKey, string | undefined> {
    const teamChar = this.database.teamChars.get(teamCharId)
    if (!teamChar) return objKeyMap(allArtifactSlotKeys, () => undefined)
    const { key: characterKey } = teamChar
    switch (buildType) {
      case 'equipped': {
        const char = this.database.chars.get(characterKey)
        if (!char) return objKeyMap(allArtifactSlotKeys, () => undefined)
        return char.equippedArtifacts
      }
      case 'real': {
        const build = this.database.builds.get(buildId)
        if (!build) return objKeyMap(allArtifactSlotKeys, () => undefined)
        return build.artifactIds
      }
    }
    return objKeyMap(allArtifactSlotKeys, () => undefined)
  }

  /**
   * Note: this doesnt return any artifacts(all undefined) when the current teamchar is using a TC Build.
   */
  getLoadoutArtifacts(
    loadouDatum: LoadoutDatum
  ): Record<ArtifactSlotKey, ICachedArtifact | undefined> {
    const artIds = this.getLoadoutArtifactIds(loadouDatum)
    return objMap(artIds, (id, slotKey) => {
      const artifact = this.database.arts.get(id)
      // (its slot can have been changed since the build was saved)
      return artifact?.slotKey === slotKey ? artifact : undefined
    })
  }
  getLoadoutArtifactData(loadoutDatum: LoadoutDatum): ArtifactData {
    return loadoutArtifactData(this.database, loadoutDatum)
  }

  followLoadoutDatum(
    { buildType, buildId, buildTcId }: LoadoutDatum,
    callback: () => void
  ) {
    return followBuild(this.database, buildType, buildId, buildTcId, callback)
  }
  followLoadoutDatumCompare(
    { compareType, compareBuildId, compareBuildTcId }: LoadoutDatum,
    callback: () => void
  ) {
    return followBuild(
      this.database,
      compareType,
      compareBuildId,
      compareBuildTcId,
      callback
    )
  }
  getActiveBuildName(
    { buildType, buildId, buildTcId }: LoadoutDatum,
    equippedName = 'Equipped Build'
  ) {
    switch (buildType) {
      case 'equipped':
        return equippedName
      case 'real':
        return this.database.builds.get(buildId)?.name ?? ''
      case 'tc':
        return this.database.buildTcs.get(buildTcId)?.name ?? ''
    }
  }
}
