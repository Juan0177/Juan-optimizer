import { DB_SLOTS, type DbSlot } from '@genshin-optimizer/common/database'

/*
 * What Drive holds of a database: versions, each a file that is never changed. A version says whose
 * changes it has (`has`), so nothing a device saves can overwrite what another did: two that save at
 * the same moment leave two latest versions, and the next sync puts them together.
 *
 * Who saves is a writer, not a device: one line of saves, each made from the one before. A device
 * that finds a save it does not know of under its own name (it never heard that it got through, or
 * its data were copied to another device) goes on under a new one. So the newest save of a writer has
 * all its older ones, and one name for each writer says exactly what a version has, also of versions
 * no longer in Drive.
 */

export type Slot = DbSlot
export const SLOTS: readonly Slot[] = DB_SLOTS
/** Where a device keeps its notes of a database (`store.ts`) */
export const notesKey = (slot: Slot) => `slot${slot}` as const

export interface Counts {
  characters: number
  artifacts: number
  weapons: number
  teams: number
}
/** What a database is, to tell two apart */
export interface About {
  name: string
  counts: Counts
  /** When it was last changed, by the clock of the device it was changed on */
  lastEdit: number
}

export type Loss = 'some' | 'most'
const LOSSES: readonly Loss[] = ['most', 'some']

export interface Version extends About {
  /** When it was made (six characters) and its writer (four): see `newVersionId` */
  id: string
  slot: Slot
  /** What it was made from: the newest version of each other writer whose changes it has */
  has: readonly string[]
  dbVersion: number
  /** The site it takes to read all of it (see `site.ts`) */
  site: string
  /** The device that saved it, and whether it was the database in use there */
  device: string
  isInUse: boolean
  /**
   * Kept to go back to only: what a device had before it took Drive's database in its place. Not
   * part of the others' line
   */
  isAside: boolean
  /**
   * It took the place of something that is kept for a while: `some` changes that newer ones won
   * over, or `most` of a database (another one came instead). What was set aside has that itself
   */
  replaces?: Loss
  /** The file in Drive */
  file: string
  /** When Drive got it */
  at: number
  size: number
}
export type NewVersion = Omit<Version, 'file' | 'at' | 'size'>

export interface DriveFile {
  id: string
  createdTime: string
  size?: string
  appProperties?: Record<string, string>
}

const FORMAT = '1'
/** What a file property may hold with its name, in bytes */
const MAX_PROPERTY = 124
const IDS_A_PROPERTY = 10
/** (a writer left out is one that was not heard of for long: its last version is new again) */
const MAX_WRITERS = 5 * IDS_A_PROPERTY

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const TIME_LENGTH = 6
/** The times in version ids count from here: six characters last till 2095 */
const FIRST_TIME = Date.UTC(2026, 0, 1)
const timeIn = (id: string) => id.slice(0, TIME_LENGTH)
export const writerOf = (id: string) => id.slice(TIME_LENGTH)
const isNewer = (a: string, b: string) => timeIn(a) > timeIn(b)

export function newWriter(): string {
  const [random] = crypto.getRandomValues(new Uint32Array(1))
  return (random % 36 ** 4).toString(36).padStart(4, '0')
}
/** The next version of `writer`: newer than all in `has`, whatever the device's clock says */
export function newVersionId(
  writer: string,
  has: readonly string[],
  now: number
): string {
  const last = has.reduce(
    (time, id) => (timeIn(id) > time ? timeIn(id) : time),
    ''
  )
  const time = Math.max(
    0,
    Math.floor((now - FIRST_TIME) / SECOND),
    last ? Number.parseInt(last, 36) + 1 : 0
  )
  return time.toString(36).padStart(TIME_LENGTH, '0') + writer
}

/** The newest version of each writer in `ids` */
export function newestOfEach(ids: Iterable<string>): string[] {
  const newest = new Map<string, string>()
  for (const id of ids) {
    const other = newest.get(writerOf(id))
    if (!other || isNewer(id, other)) newest.set(writerOf(id), id)
  }
  return [...newest.values()].sort().reverse().slice(0, MAX_WRITERS)
}
/** Whether what has the changes of `ids` has those of `version` */
export const isAmong = ({ id }: Pick<Version, 'id'>, ids: Iterable<string>) => {
  for (const other of ids)
    if (writerOf(other) === writerOf(id) && !isNewer(id, other)) return true
  return false
}
export const allIn = ({ id, has }: Pick<Version, 'id' | 'has'>) => [id, ...has]
/**
 * Whether two were made from the same one (a writer in both: they have at least its first version).
 * Those of two devices that both began with Drive empty are not
 */
export const isRelated = (a: readonly string[], b: readonly string[]) =>
  a.some((id) => b.some((other) => writerOf(other) === writerOf(id)))
/** Of versions with nothing in common, those that can be put together with the first one */
export const relatedToFirst = <T extends Pick<Version, 'id' | 'has'>>(
  versions: readonly T[]
): T[] =>
  versions.filter(
    (v) => v === versions[0] || isRelated(allIn(v), allIn(versions[0]))
  )

/** `text` cut to so many bytes, no character cut in two */
function fitting(text: string, bytes: number) {
  const encoder = new TextEncoder()
  let left = bytes
  let fits = ''
  for (const char of text) {
    left -= encoder.encode(char).length
    if (left < 0) break
    fits += char
  }
  return fits
}

export const fileNameOf = ({ slot, id }: NewVersion) => `database-${slot}-${id}`

/** `size`: of the file, to know a whole one */
export function propertiesOf(
  version: NewVersion,
  size: number
): Record<string, string> {
  const { counts, has } = version
  const properties: Record<string, string> = {
    format: FORMAT,
    id: version.id,
    slot: String(version.slot),
    name: version.name,
    counts: [
      counts.characters,
      counts.artifacts,
      counts.weapons,
      counts.teams,
    ].join(),
    edited: String(version.lastEdit),
    db: String(version.dbVersion),
    site: version.site,
    device: version.device,
    size: String(size),
    ...(version.isInUse && { used: '1' }),
    ...(version.isAside && { aside: '1' }),
    ...(version.replaces && { replaces: version.replaces }),
  }
  for (let i = 0; i * IDS_A_PROPERTY < has.length; i++)
    properties[`has${i}`] = has
      .slice(i * IDS_A_PROPERTY, (i + 1) * IDS_A_PROPERTY)
      .join()
  for (const [key, value] of Object.entries(properties))
    properties[key] = fitting(value, MAX_PROPERTY - key.length)
  return properties
}

/** The version that a file is (none: it is of another format, or not whole, and not touched) */
export function versionIn({
  id: file,
  createdTime,
  size,
  appProperties: p,
}: DriveFile): Version | undefined {
  const slot = Number(p?.['slot']) as Slot
  if (!p || p['format'] !== FORMAT || !p['id'] || !SLOTS.includes(slot))
    return undefined
  if (p['size'] !== undefined && p['size'] !== size) return undefined
  const [characters = 0, artifacts = 0, weapons = 0, teams = 0] = (
    p['counts'] ?? ''
  )
    .split(',')
    .map((n) => Number(n) || 0)
  const has: string[] = []
  for (let i = 0; p[`has${i}`]; i++) has.push(...p[`has${i}`].split(','))
  return {
    id: p['id'],
    slot,
    has,
    name: p['name'] ?? '',
    counts: { characters, artifacts, weapons, teams },
    lastEdit: Number(p['edited']) || 0,
    dbVersion: Number(p['db']) || 0,
    site: p['site'] ?? '',
    device: p['device'] ?? '',
    isInUse: p['used'] === '1',
    isAside: p['aside'] === '1',
    replaces: LOSSES.find((loss) => loss === p['replaces']),
    file,
    at: Date.parse(createdTime) || 0,
    size: Number(size) || 0,
  }
}
/**
 * The versions among Drive's files. One can be there twice, and counts once: where no answer comes
 * to a save, a browser asks for it again by itself
 */
export function versionsIn(files: readonly DriveFile[]): Version[] {
  const found = new Map<string, Version>()
  for (const file of files) {
    const version = versionIn(file)
    if (!version) continue
    const name = fileNameOf(version)
    const other = found.get(name)
    if (!other || other.at < version.at) found.set(name, version)
  }
  return [...found.values()]
}

/** In the same order on every device */
export const newestFirst = (a: Version, b: Version) =>
  b.at - a.at || (a.id < b.id ? 1 : -1)

/** A database's versions, without those that are only kept to go back to */
export const lineOf = (versions: readonly Version[], slot: Slot) =>
  versions.filter((v) => v.slot === slot && !v.isAside)

/** Those whose changes no other one of them has */
export const latestOf = <T extends Pick<Version, 'id' | 'has'>>(
  versions: readonly T[]
): T[] =>
  versions.filter(
    (v) => !versions.some((other) => other !== v && isAmong(v, allIn(other)))
  )
/** The latest versions of a database. More than one: they are to be put together */
export const headsOf = (versions: readonly Version[], slot: Slot): Version[] =>
  latestOf(lineOf(versions, slot)).sort(newestFirst)

const KEEP_NEWEST = 5
/** What was set aside, and what another version took the place of */
const KEEP_REPLACED = 30 * DAY
/**
 * So many of each `Loss` at most (each can be a megabyte of the player's space): however many small
 * changes gave way, none pushes out a whole database
 */
const MOST_REPLACED = 30
/** One version for each stretch of time is kept, longer ones further back */
const stretchAt = (age: number) =>
  age < HOUR
    ? 15 * MINUTE
    : age < DAY
      ? 3 * HOUR
      : age < 14 * DAY
        ? DAY
        : undefined

/**
 * The versions of a database that are not kept any longer. How old they are goes by Drive's clock (its
 * newest file is of now or a little earlier): this device's may be wrong
 */
export function outdated(versions: readonly Version[], slot: Slot): Version[] {
  const now = Math.max(...versions.map(({ at }) => at))
  const heads = headsOf(versions, slot)
  // (what they were made from is needed to put them together)
  if (heads.length > 1) return []
  const all = versions.filter((v) => v.slot === slot).sort(newestFirst)
  const line = all.filter((v) => !v.isAside)
  // (with the version itself: it is the one that says so)
  const replaced = LOSSES.flatMap((loss) =>
    all
      .filter((v) => v.replaces === loss && now - v.at < KEEP_REPLACED)
      .slice(0, MOST_REPLACED)
  ).flatMap((v) => (v.isAside ? [v] : [v, ...madeFrom(v, line)]))
  const kept = new Set([...heads, ...replaced, ...line.slice(0, KEEP_NEWEST)])
  const taken = new Set<string>()
  for (const version of line) {
    const stretch = stretchAt(now - version.at)
    if (!stretch) continue
    const place = `${stretch} ${Math.floor(version.at / stretch)}`
    if (!taken.has(place)) kept.add(version)
    taken.add(place)
  }
  return all.filter((version) => !kept.has(version))
}
/** What a version was made from: the latest others that it has the changes of */
const madeFrom = (version: Version, line: readonly Version[]) =>
  latestOf(
    line.filter((other) => other !== version && isAmong(other, allIn(version)))
  )
