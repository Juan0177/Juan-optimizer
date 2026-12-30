import { RUN_KINDS, type Run } from './runs'
import { type DriveFile, SLOTS, type Slot } from './versions'

/*
 * What Drive holds of what runs found: a file for each result, never changed. A later one takes its
 * place, whichever device it is from. (Sites from before this leave them alone: they are of another
 * format than versions.)
 */

export interface RunFile extends Run {
  slot: Slot
  /** The site that found it (see `site.ts`), and its database version */
  site: string
  dbVersion: number
  /** The file in Drive, and when Drive got it */
  file: string
  savedAt: number
  size: number
}
export type NewRunFile = Omit<RunFile, 'file' | 'savedAt' | 'size'>

const FORMAT = 'run1'

export const runFileName = ({ slot, kind, team }: NewRunFile) =>
  `result-${slot}-${kind}-${team}`

/** `size`: of the file, to know a whole one */
export const runProperties = (
  { slot, kind, team, members, at, site, dbVersion }: NewRunFile,
  size: number
): Record<string, string> => ({
  format: FORMAT,
  slot: String(slot),
  kind,
  team,
  members: members.join(),
  at: String(at),
  site,
  db: String(dbVersion),
  size: String(size),
})

/** The result that a file is (none: it is of another format, or not whole) */
export function runIn({
  id: file,
  createdTime,
  size,
  appProperties: p,
}: DriveFile): RunFile | undefined {
  const slot = Number(p?.['slot']) as Slot
  const kind = RUN_KINDS.find((name) => name === p?.['kind'])
  if (!p || p['format'] !== FORMAT || !kind || !SLOTS.includes(slot))
    return undefined
  if (!p['team'] || !p['members'] || p['size'] !== size) return undefined
  return {
    slot,
    kind,
    team: p['team'],
    members: p['members'].split(','),
    at: Number(p['at']) || 0,
    site: p['site'] ?? '',
    dbVersion: Number(p['db']) || 0,
    file,
    savedAt: Date.parse(createdTime) || 0,
    size: Number(size) || 0,
  }
}
export const runsAmong = (files: readonly DriveFile[]): RunFile[] =>
  files.flatMap((file) => runIn(file) ?? [])
