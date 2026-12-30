import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/** A copy of the database for workers (`databaseSnapshot`) */
export interface Snapshot {
  key: string
  dbIndex: ArtCharDatabase['dbIndex']
  entries: Record<string, string>
}

/**
 * Scope for `databaseSnapshot`: trims unrelated teams, inventory artifacts, and cached run blobs
 * so workers stay compact and immune to volatile result writes.
 */
export interface SnapshotScope {
  /** Only include this team and the characters/loadouts/weapons/builds/optConfigs it references. */
  teamId?: string
  /**
   * Which artifacts to include when `teamId` is set:
   * - `'none'`: omit all `artifact_*`
   * - `'team'` (default): only artifacts equipped by `teamId` plus `extraArtifactIds`
   * - `'all'`: include every `artifact_*` in the database
   */
  artifacts?: 'none' | 'team' | 'all'
  /** Additional artifact IDs to include when `artifacts === 'team'` (e.g. saved run builds) */
  extraArtifactIds?: Iterable<string | undefined>
  /** Additional weapon IDs to include when `teamId` is set (e.g. saved run weapons) */
  extraWeaponIds?: Iterable<string | undefined>
  /** Include all characters, weapons, and builds (e.g. full Team Optimize with `useOtherChars`) */
  allEquipment?: boolean
  /**
   * Strip `teamOpt.attacks`, `teamOpt.kqm.attacks` and `rotationDocuments` from the scoped team
   * entry: workers given their attacks or rotation text explicitly never read them from the copy.
   */
  omitTeamAttacks?: boolean
}

/** Recent snapshots per database keyed by content key (avoids cloning unchanged snapshots) */
const snapshotCache = new WeakMap<ArtCharDatabase, Map<string, Snapshot>>()

const SNAPSHOT_CACHE_MAX = 4

/** A string's FNV-1a hash, continued from `h` */
function hash(text: string, h: number) {
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const EXCLUDED_SNAPSHOT_KEYS = new Set(['teamKqmResults', 'teamOptResults'])

const EXCLUDED_SNAPSHOT_PREFIXES = [
  'teamKqmRun_',
  'teamOptRun_',
  'generatedBuildList_',
  'pandoGeneratedBuildList_',
  'pandoOptConfig_',
  'pandoTeam_',
  'display_',
]

function isExcludedSnapshotKey(key: string) {
  if (EXCLUDED_SNAPSHOT_KEYS.has(key)) return true
  for (const prefix of EXCLUDED_SNAPSHOT_PREFIXES)
    if (key.startsWith(prefix)) return true
  return false
}

/** Strip volatile `lastEdit` from `dbMeta` and, when requested, heavy saved attack blobs from the scoped team */
function normalizeSnapshotValue(
  key: string,
  value: string,
  scope?: SnapshotScope
): string {
  if (key === 'dbMeta') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && 'lastEdit' in parsed)
        return JSON.stringify({ ...parsed, lastEdit: 0 })
    } catch {
      // keep raw value
    }
    return value
  }
  if (scope?.omitTeamAttacks && key === scope.teamId) {
    try {
      const parsed = JSON.parse(value) as Record<string, unknown>
      if (parsed && typeof parsed === 'object') {
        const { rotationDocuments: _docs, ...rest } = parsed
        const rawTeamOpt = rest['teamOpt']
        if (rawTeamOpt && typeof rawTeamOpt === 'object') {
          const teamOpt = rawTeamOpt as Record<string, unknown>
          const rawKqm = teamOpt['kqm']
          let kqm = rawKqm
          if (rawKqm && typeof rawKqm === 'object' && 'attacks' in rawKqm) {
            const { attacks: _kqmAttacks, ...kqmRest } = rawKqm as Record<
              string,
              unknown
            >
            kqm = kqmRest
          }
          rest['teamOpt'] = {
            ...teamOpt,
            attacks: {},
            ...(kqm !== undefined ? { kqm } : {}),
          }
        }
        return JSON.stringify(rest)
      }
    } catch {
      // keep raw value
    }
  }
  return value
}

function isEquipmentKey(key: string) {
  return (
    key.startsWith('char_') ||
    key.startsWith('charMeta_') ||
    key.startsWith('weapon_') ||
    key.startsWith('build_') ||
    key.startsWith('buildTc_')
  )
}

function snapshotPairs(
  database: ArtCharDatabase,
  scope?: SnapshotScope
): [string, string][] {
  const teamId = scope?.teamId
  const team = teamId ? database.teams.get(teamId) : undefined
  if (!teamId || !team) {
    const out: [string, string][] = []
    for (const [k, v] of database.storage.entries) {
      if (isExcludedSnapshotKey(k)) continue
      out.push([k, normalizeSnapshotValue(k, v, scope)])
    }
    return out
  }

  const artifacts = scope.artifacts ?? 'team'
  const needed = new Set<string>(['db_ver', 'dbIndex', 'dbMeta', teamId])
  const addId = (id: string | undefined) => {
    if (id) needed.add(id)
  }
  for (const loadoutDatum of team.loadoutData) {
    if (!loadoutDatum) continue
    addId(loadoutDatum.teamCharId)
    const teamChar = database.teamChars.get(loadoutDatum.teamCharId)
    if (teamChar) {
      addId(database.chars.toStorageKey(teamChar.key))
      addId(database.charMeta.toStorageKey(teamChar.key))
      addId(teamChar.optConfigId)
      const char = database.chars.get(teamChar.key)
      if (char) {
        addId(char.equippedWeapon)
        if (artifacts === 'team')
          for (const id of Object.values(char.equippedArtifacts)) addId(id)
      }
    }
    for (const buildId of [loadoutDatum.buildId, loadoutDatum.compareBuildId]) {
      if (!buildId) continue
      addId(buildId)
      const build = database.builds.get(buildId)
      if (build) {
        addId(build.weaponId)
        if (artifacts === 'team')
          for (const id of Object.values(build.artifactIds)) addId(id)
      }
    }
    addId(loadoutDatum.buildTcId)
    addId(loadoutDatum.compareBuildTcId)
    addId(database.teams.getLoadoutWeaponId(loadoutDatum))
    if (artifacts === 'team')
      for (const id of Object.values(
        database.teams.getLoadoutArtifactIds(loadoutDatum)
      ))
        addId(id)
  }
  if (scope.extraWeaponIds) for (const id of scope.extraWeaponIds) addId(id)
  if (artifacts === 'team' && scope.extraArtifactIds)
    for (const id of scope.extraArtifactIds) addId(id)

  const out: [string, string][] = []
  if (scope.allEquipment || artifacts === 'all') {
    for (const [k, v] of database.storage.entries) {
      if (isExcludedSnapshotKey(k)) continue
      if (
        needed.has(k) ||
        (scope.allEquipment && isEquipmentKey(k)) ||
        (artifacts === 'all' && k.startsWith('artifact_'))
      )
        out.push([k, normalizeSnapshotValue(k, v, scope)])
    }
    return out
  }

  for (const k of [...needed].sort()) {
    const raw = database.storage.getString(k)
    if (raw !== undefined) out.push([k, normalizeSnapshotValue(k, raw, scope)])
  }
  return out
}

/** The database as it is now, for workers (scoped and cached so unchanged snapshots are reused) */
export function databaseSnapshot(
  database: ArtCharDatabase,
  scope?: SnapshotScope
): Snapshot {
  const entries = snapshotPairs(database, scope)
  let h = 2166136261
  let size = 0
  for (const [k, v] of entries) {
    h = hash(k, h)
    h = hash(v, h)
    size += k.length + v.length
  }
  const mode = scope?.omitTeamAttacks ? ':slim' : ''
  const key = `${database.dbIndex}:${scope?.teamId ?? '*'}${mode}:${entries.length}:${size}:${h}`
  let cache = snapshotCache.get(database)
  const hit = cache?.get(key)
  if (hit) return hit
  const next: Snapshot = {
    key,
    dbIndex: database.dbIndex,
    entries: Object.fromEntries(entries),
  }
  if (!cache) {
    cache = new Map()
    snapshotCache.set(database, cache)
  }
  cache.set(key, next)
  while (cache.size > SNAPSHOT_CACHE_MAX)
    cache.delete(cache.keys().next().value!)
  return next
}
