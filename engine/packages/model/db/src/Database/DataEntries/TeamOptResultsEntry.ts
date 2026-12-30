import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataEntry } from '../DataEntry'
import type { Team } from '../DataManagers/Team'
import type { TeamOpt, TeamOptAttack } from '../DataManagers/TeamOpt'
import { validateTeamOpt } from '../DataManagers/teamOptSchema'
import { isPackedKqmRun, packKqmRun, unpackKqmRun } from './packKqmRun'

/**
 * A team's last Team Optimize result, kept across reloads. The result's shape belongs to the
 * optimizer (gi/ui `TeamOptResult`): it is only checked here to have builds and weapons, and the
 * optimizer drops it when its artifacts, weapons or members no longer match.
 */
export interface TeamOptSavedRun {
  /** When it was found (ms since 1970) */
  savedAt: number
  roster?: string
  /** The character optimization requirements used for this run. */
  requirementsKey?: string
  /** The members' levels, talents and switches its damage was found with (page-team `damageInputsKey`) */
  inputsKey?: string
  gearKey?: string
  /** Written text, opener, timing and frame data used by the run. */
  rotationKey?: string
  /** How long the run took (seconds) */
  seconds: number
  /** The settings it was found with: its rotation (the result's attack indices follow it) */
  teamOpt: TeamOpt
  /** The enemy it was found for (the team's then: level, RES, DEF, the preset it was) */
  enemy?: Pick<Team, 'enemyOverride' | 'enemyPreset'>
  result: {
    builds: Record<string, Record<string, string | undefined>>
    weapons: Record<string, string>
  } & Record<string, unknown>
  /**
   * What raises the team's damage, per team build shown (0: the best, 1: the next…), as far as it
   * was computed. Its shape belongs to the optimizer's page (`key`: what it was computed for).
   */
  sensitivity?: Record<string, TeamOptSavedSensitivity>
}
export interface TeamOptSavedSensitivity {
  key: string
  cells: Record<string, Record<string, number | null>>
  done: boolean
}

/** A result in brief: its best team build's damage, the rotation's length and its members */
export interface TeamOptRunSummary {
  total: number
  /** Seconds; absent: damage only */
  rotationTime?: number
  members: string[]
}

/** A team's damage with its own builds, what it was worked out from and with */
export interface TeamCurrentDps extends TeamOptRunSummary {
  /** A print of the team, its builds and its settings then: another one now, another damage */
  key?: string
  /** The bonuses on the enemy's HP, for the share of the fight they are on */
  states?: NonNullable<TeamOptAttack['states']>
}

/**
 * A team's saved result in the entry: when, its sensitivity and its summary (the result is under
 * its own key)
 */
export type TeamOptRunIndex = Pick<
  TeamOptSavedRun,
  'savedAt' | 'sensitivity'
> & {
  summary?: TeamOptRunSummary
  /** (absent: a result from before this was kept; see `runChangedAt`) */
  changedAt?: number
}

/**
 * When a team's saved result last became what it is: found, its equipment ranked, or put back by
 * Undo. Of two devices' results the later one is the team's
 */
export const runChangedAt = (run: { savedAt: number; changedAt?: number }) =>
  run.changedAt ?? run.savedAt
/** ...for one saved now: later than the one it takes the place of, whatever the clock says */
export const nextRunChange = (
  before: { savedAt: number; changedAt?: number } | undefined
) => Math.max(Date.now(), before ? runChangedAt(before) + 1 : 0)

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

/** A saved result's summary (undefined: no total to show) */
export function teamOptRunSummary(
  run: Pick<TeamOptSavedRun, 'teamOpt' | 'result'>
): TeamOptRunSummary | undefined {
  const after = run.result['after']
  const total = isObject(after) ? after['total'] : undefined
  if (!isFiniteNumber(total)) return undefined
  const time = run.result['rotationTime'] ?? run.teamOpt.rotationTime
  return {
    total,
    ...(isFiniteNumber(time) && time > 0 ? { rotationTime: time } : {}),
    members: Object.keys(run.result.builds),
  }
}

const validSummary = (v: unknown): TeamOptRunSummary | undefined =>
  isObject(v) &&
  isFiniteNumber(v['total']) &&
  Array.isArray(v['members']) &&
  v['members'].every((m) => typeof m === 'string') &&
  (v['rotationTime'] === undefined || isFiniteNumber(v['rotationTime']))
    ? (v as unknown as TeamOptRunSummary)
    : undefined

const validStates = (v: TeamCurrentDps) =>
  v.states === undefined ||
  (Array.isArray(v.states) &&
    v.states.every((s) => isObject(s) && Array.isArray(s['path'])))

/**
 * Per team (id), its last result's index. (One field, replaced whole: `set` merges top-level
 * keys.) Each result itself is packed under its own storage key (`runStorageKey`), so loading the
 * database reads none of them and saving one writes only it.
 */
export interface ITeamOptResultsEntry {
  runs: Record<string, TeamOptRunIndex>
  /** Per team (id), its rotation's damage with its own builds */
  current?: Record<string, TeamCurrentDps>
}

/** As the browser's storage keeps the entry (older versions kept each result inside it) */
export interface ITeamOptResultsStored {
  runs: Record<string, TeamOptRunIndex | TeamOptSavedRun>
  current?: Record<string, TeamCurrentDps>
}

/** The storage key of a team's packed result */
export const runStorageKey = (teamId: string) => `teamOptRun_${teamId}`

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null

/** A saved `TeamOptSavedSensitivity`, checked (undefined: not one) */
export const validSensitivity = (
  value: unknown
): TeamOptSavedSensitivity | undefined =>
  isObject(value) &&
  typeof value['key'] === 'string' &&
  // (older versions keyed it by the attacks' whole JSON, megabytes per result: computed again)
  value['key'].length <= 64 &&
  isObject(value['cells'])
    ? {
        key: value['key'],
        cells: value['cells'] as TeamOptSavedSensitivity['cells'],
        done: value['done'] === true,
      }
    : undefined

function validSensitivities(
  value: unknown
): TeamOptRunIndex['sensitivity'] | undefined {
  const sensitivities: Record<string, TeamOptSavedSensitivity> = {}
  for (const [index, entry] of Object.entries(isObject(value) ? value : {})) {
    const valid = validSensitivity(entry)
    if (valid) sensitivities[index] = valid
  }
  return Object.keys(sensitivities).length ? sensitivities : undefined
}

/** A run's enemy: numbers only, and a preset's name */
const validEnemy = (
  enemy: unknown
): enemy is Pick<Team, 'enemyOverride' | 'enemyPreset'> =>
  isObject(enemy) &&
  isObject(enemy['enemyOverride']) &&
  Object.values(enemy['enemyOverride']).every((v) => typeof v === 'number') &&
  (enemy['enemyPreset'] === undefined ||
    typeof enemy['enemyPreset'] === 'string')

/** A saved result without its index fields, checked (undefined: not one) */
function checkedRun(
  run: unknown
): Omit<TeamOptSavedRun, 'savedAt' | 'sensitivity'> | undefined {
  if (!isObject(run)) return undefined
  const {
    seconds,
    teamOpt,
    result,
    enemy,
    roster,
    requirementsKey,
    inputsKey,
    gearKey,
    rotationKey,
  } = run
  const settings = validateTeamOpt(teamOpt)
  if (!settings || !isObject(result)) return undefined
  if (!isObject(result['builds']) || !isObject(result['weapons']))
    return undefined
  return {
    ...(typeof roster === 'string' ? { roster } : {}),
    ...(typeof requirementsKey === 'string' ? { requirementsKey } : {}),
    ...(typeof inputsKey === 'string' ? { inputsKey } : {}),
    ...(typeof gearKey === 'string' ? { gearKey } : {}),
    ...(typeof rotationKey === 'string' ? { rotationKey } : {}),
    seconds: typeof seconds === 'number' ? seconds : 0,
    teamOpt: settings,
    ...(validEnemy(enemy) ? { enemy } : {}),
    result: result as TeamOptSavedRun['result'],
  }
}

export class TeamOptResultsEntry extends DataEntry<
  'teamOptResults',
  'teamOptResults',
  ITeamOptResultsEntry,
  ITeamOptResultsStored
> {
  /**
   * Each saved result, packed, as the storage holds it under `runStorageKey` (the same strings):
   * kept here too so that a database moved to another storage (`saveStorage`) takes them along.
   * (Declared only: the base constructor fills it through `validate`.)
   */
  private declare packed?: Map<string, string>
  private get packedRuns() {
    this.packed ??= new Map()
    return this.packed
  }

  constructor(database: ArtCharDatabase) {
    super(database, 'teamOptResults', () => ({ runs: {} }), 'teamOptResults')
    // (results an index no longer lists: one dropped while loading, or by an older version)
    const runs = this.get().runs
    this.database.storage.removeForKeys(
      (key) =>
        key.startsWith(runStorageKey('')) &&
        !(key.slice(runStorageKey('').length) in runs)
    )
  }
  /**
   * The index, checked. A result an older version kept inside the entry moves to its own key
   * (packed); a result whose key is gone leaves the index.
   */
  override validate(obj: unknown): ITeamOptResultsStored | undefined {
    if (!isObject(obj)) return undefined
    const runs: ITeamOptResultsEntry['runs'] = {}
    for (const [teamId, saved] of Object.entries(
      isObject(obj['runs']) ? obj['runs'] : {}
    )) {
      if (!isObject(saved)) continue
      let packed: string | undefined
      if ('result' in saved) {
        const checked = checkedRun(saved)
        if (!checked) continue
        packed = JSON.stringify(packKqmRun(checked))
        if (!this.writePacked(teamId, packed)) continue
      } else
        packed =
          this.database.storage.getString(runStorageKey(teamId)) ??
          this.packedRuns.get(teamId)
      if (!packed) continue
      this.packedRuns.set(teamId, packed)
      const sensitivity = validSensitivities(saved['sensitivity'])
      const summary = validSummary(saved['summary'])
      runs[teamId] = {
        savedAt: typeof saved['savedAt'] === 'number' ? saved['savedAt'] : 0,
        ...(isFiniteNumber(saved['changedAt'])
          ? { changedAt: saved['changedAt'] }
          : {}),
        ...(sensitivity ? { sensitivity } : {}),
        ...(summary ? { summary } : {}),
      }
    }
    const current = Object.fromEntries(
      Object.entries(isObject(obj['current']) ? obj['current'] : {}).flatMap(
        ([teamId, saved]) => {
          const summary = validSummary(saved)
          return summary && validStates(summary)
            ? [[teamId, summary]]
            : []
        }
      )
    )
    return { runs, ...(Object.keys(current).length ? { current } : {}) }
  }
  override toCache(stored: ITeamOptResultsStored): ITeamOptResultsEntry {
    // (`validate` has moved the results to their keys: the index alone)
    return stored as ITeamOptResultsEntry
  }
  override deCache(cached: ITeamOptResultsEntry): ITeamOptResultsStored {
    return cached
  }
  /**
   * The entry as the storage has it, which every change starts from: another tab, or Drive sync, can
   * have saved results since this database was opened (a run keeps the one it started with)
   */
  private get saved(): ITeamOptResultsEntry {
    const stored = this.validate(this.getStorage())
    return stored ? this.toCache(stored) : this.get()
  }
  /** The entry and every saved result, written to the (new) storage */
  override saveStorage() {
    super.saveStorage()
    for (const [teamId, packed] of this.packedRuns)
      if (teamId in this.get().runs) this.writePacked(teamId, packed)
  }
  /** The entry and every saved result, out of the storage (kept here: `saveStorage` may follow) */
  override clearStorage() {
    super.clearStorage()
    for (const teamId of this.packedRuns.keys())
      this.database.storage.remove(runStorageKey(teamId))
  }
  override clear() {
    for (const teamId of [...this.packedRuns.keys()]) this.dropRun(teamId)
    super.clear()
  }
  override copyCacheFrom(other: this) {
    super.copyCacheFrom(other)
    this.packed = new Map(other.packedRuns)
  }
  collectPackedEntries(target: Map<string, string>) {
    const runs = this.get().runs
    for (const [teamId, packed] of this.packedRuns)
      if (teamId in runs) target.set(runStorageKey(teamId), packed)
  }
  collectPackedKeys(target: Set<string>) {
    for (const teamId of this.packedRuns.keys())
      target.add(runStorageKey(teamId))
  }
  /** A team's saved result (unpacked from its key: a copy of its own), if it still validates */
  getRun(teamId: string): TeamOptSavedRun | undefined {
    const index = this.get().runs[teamId]
    const packed = index && this.packedRuns.get(teamId)
    if (!packed) return undefined
    let run: unknown
    try {
      run = JSON.parse(packed)
      if (isPackedKqmRun(run)) run = unpackKqmRun(run)
    } catch {
      return undefined
    }
    const checked = checkedRun(run)
    return (
      checked && {
        ...checked,
        savedAt: index.savedAt,
        ...(index.sensitivity
          ? { sensitivity: structuredClone(index.sensitivity) }
          : {}),
      }
    )
  }
  /**
   * Saves what raises the damage of one of the team builds of a team's last result (`savedAt`
   * says which result: a newer one is left as it is)
   */
  setSensitivity(
    teamId: string,
    savedAt: number,
    index: number,
    value: TeamOptSavedSensitivity
  ) {
    const { runs } = this.saved
    const run = runs[teamId]
    if (!run || run.savedAt !== savedAt) return
    this.writeIndex({
      ...runs,
      [teamId]: { ...run, sensitivity: { ...run.sensitivity, [index]: value } },
    })
  }
  /**
   * Saves (or with `undefined`, forgets) a team's last result. When the browser's storage is full,
   * other teams' results make room (the oldest first), else this one is not saved.
   */
  setRun(teamId: string, run: TeamOptSavedRun | undefined) {
    const runs = { ...this.saved.runs }
    if (!run) {
      if (!(teamId in runs) && !(teamId in this.get().runs)) return
      delete runs[teamId]
      this.dropRun(teamId)
      this.writeIndex(runs)
      return
    }
    const { savedAt, sensitivity, ...rest } = run
    const packed = JSON.stringify(packKqmRun(rest))
    const others = Object.entries(runs)
      .filter(([id]) => id !== teamId)
      .sort(([, a], [, b]) => b.savedAt - a.savedAt)
      .map(([id]) => id)
    while (!this.writePacked(teamId, packed)) {
      const oldest = others.pop()
      if (!oldest) return
      delete runs[oldest]
      this.dropRun(oldest)
    }
    this.packedRuns.set(teamId, packed)
    const sensitivities = validSensitivities(sensitivity)
    const summary = teamOptRunSummary(run)
    runs[teamId] = {
      savedAt,
      changedAt: nextRunChange(runs[teamId]),
      ...(sensitivities ? { sensitivity: sensitivities } : {}),
      ...(summary ? { summary } : {}),
    }
    this.writeIndex(runs)
  }
  /**
   * A team's last result in brief (one saved before summaries were kept: worked out from it once,
   * kept in memory, so reading it writes nothing)
   */
  getSummary(teamId: string): TeamOptRunSummary | undefined {
    const index = this.get().runs[teamId]
    if (!index) return undefined
    if (index.summary) return index.summary
    const key = `${teamId}|${index.savedAt}`
    if (!this.derived.has(key)) {
      const run = this.getRun(teamId)
      this.derived.set(key, run && teamOptRunSummary(run))
    }
    return this.derived.get(key)
  }
  /** The team's damage with its own builds, as last worked out (`setCurrent`) */
  getCurrent(teamId: string): TeamCurrentDps | undefined {
    return this.get().current?.[teamId]
  }
  /** Saves (or with `undefined`, forgets) it; one that is the same writes nothing */
  setCurrent(teamId: string, summary: TeamCurrentDps | undefined) {
    const known = this.getCurrent(teamId)
    if (JSON.stringify(known) === JSON.stringify(summary)) return
    this.write((saved) => {
      const { [teamId]: _, ...others } = saved?.current ?? {}
      return { current: summary ? { ...others, [teamId]: summary } : others }
    })
  }
  /** Summaries worked out from results saved without one (by team and the result's time) */
  private declare derivedSummaries?: Map<string, TeamOptRunSummary | undefined>
  private get derived() {
    this.derivedSummaries ??= new Map()
    return this.derivedSummaries
  }
  /** A result's packed form under its key; false when the browser's storage is full */
  private writePacked(teamId: string, packed: string) {
    try {
      this.database.storage.setString(runStorageKey(teamId), packed)
      return true
    } catch (e) {
      // (QuotaExceededError: the storage keeps what it had)
      if (e instanceof DOMException) return false
      throw e
    }
  }
  private dropRun(teamId: string) {
    this.packedRuns.delete(teamId)
    this.database.storage.remove(runStorageKey(teamId))
  }
  private writeIndex(runs: ITeamOptResultsEntry['runs']) {
    this.write({ runs })
  }
  private write(value: Parameters<this['set']>[0]) {
    try {
      this.set(value)
    } catch (e) {
      if (!(e instanceof DOMException)) throw e
    }
  }
  // Results point at this database's own artifacts and weapons (ids that a GOOD import changes):
  // never part of a GOOD export or import
  override exportGOOD() {}
  override importGOOD() {}
}
