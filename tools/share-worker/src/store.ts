import type { TeamInBrief } from './team'

/** The D1 binding's calls used here (no @cloudflare/workers-types needed) */
export interface Statement {
  bind(...values: (string | number | null)[]): Statement
  all<Row>(): Promise<{ results: Row[]; meta: { size_after?: number } }>
}
export interface Database {
  prepare(sql: string): Statement
  /** All of them or, when one fails, none */
  batch(statements: Statement[]): Promise<unknown>
}

export type Site = 'released' | 'beta' | 'local' | 'other'

/** No 0, O, I and l: they look alike */
const LETTERS = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const ID_LENGTH = 7
const MAX_ID_LENGTH = 12
export const isId = (id: string) =>
  id.length >= ID_LENGTH &&
  id.length <= MAX_ID_LENGTH &&
  [...id].every((letter) => LETTERS.includes(letter))

/** The free plan's database holds 500 MB; it answers how full it is with every question */
const FULL = 470_000_000
const NEARLY_FULL = 400_000_000
/** What one day may add */
const MAX_DAY = 40_000_000
/** Days without being opened, after which a team is deleted */
const KEPT = 365
const KEPT_WHEN_NEARLY_FULL = 90
/** How old (days) the note of the last opening may get */
const OPENED_WITHIN = 7

const DAY = 24 * 60 * 60_000
export const today = () => Math.floor(Date.now() / DAY)

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** The id's letters, as many as are asked for: made from the data, so the same team has one id */
function lettersOf(hash: string) {
  let rest = BigInt(`0x${hash}`)
  let letters = ''
  while (letters.length < MAX_ID_LENGTH) {
    letters += LETTERS[Number(rest % 58n)]
    rest /= 58n
  }
  return letters
}

/** Keeps a team and says under which id; 'full' when there is no room (today) */
export async function keepTeam(
  db: Database,
  data: string,
  { name, members, dps }: TeamInBrief,
  site: Site
): Promise<string | 'full'> {
  const hash = await sha256(data)
  const letters = lettersOf(hash)
  let id = ''
  for (let length = ID_LENGTH; length <= MAX_ID_LENGTH; length++) {
    const at = letters.slice(0, length)
    const { results } = await db
      .prepare('SELECT hash, opened FROM team WHERE id = ?')
      .bind(at)
      .all<{ hash: string; opened: number }>()
    const [found] = results
    if (found?.hash === hash) {
      await noteOpened(db, at, found.opened)
      return at
    }
    if (!found) {
      id = at
      break
    }
  }
  const day = today()
  const { results, meta } = await db
    .prepare('SELECT size FROM day WHERE day = ?')
    .bind(day)
    .all<{ size: number }>()
  const filled = meta.size_after ?? 0
  if (!results.length) await deleteUnused(db, filled > NEARLY_FULL)
  if (!id || filled > FULL || (results[0]?.size ?? 0) + data.length > MAX_DAY)
    return 'full'
  await db.batch([
    db
      .prepare(
        // (somebody else may just have shared the very same team)
        `INSERT INTO team (id, hash, site, name, members, dps, made, opened, data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`
      )
      .bind(
        id,
        hash,
        site,
        name,
        members.join(' '),
        dps ?? null,
        day,
        day,
        data
      ),
    db
      .prepare(
        `INSERT INTO day (day, size) VALUES (?, ?)
        ON CONFLICT (day) DO UPDATE SET size = size + excluded.size`
      )
      .bind(day, data.length),
  ])
  return id
}

/** Once a day, with the first team added */
const deleteUnused = (db: Database, isNearlyFull: boolean) =>
  db.batch([
    db
      .prepare('DELETE FROM team WHERE opened < ?')
      .bind(today() - (isNearlyFull ? KEPT_WHEN_NEARLY_FULL : KEPT)),
    db.prepare('DELETE FROM day WHERE day < ?').bind(today() - KEPT),
  ])

export async function noteOpened(db: Database, id: string, opened: number) {
  if (today() - opened < OPENED_WITHIN) return
  await db.batch([
    db.prepare('UPDATE team SET opened = ? WHERE id = ?').bind(today(), id),
  ])
}

export async function teamData(db: Database, id: string) {
  const { results } = await db
    .prepare('SELECT data, opened FROM team WHERE id = ?')
    .bind(id)
    .all<{ data: string; opened: number }>()
  return results[0]
}

export async function keptInBrief(
  db: Database,
  id: string
): Promise<(TeamInBrief & { site: string }) | undefined> {
  const { results } = await db
    .prepare('SELECT site, name, members, dps FROM team WHERE id = ?')
    .bind(id)
    .all<{ site: string; name: string; members: string; dps: number | null }>()
  const [found] = results
  return (
    found && {
      site: found.site,
      name: found.name,
      members: found.members.split(' '),
      ...(found.dps ? { dps: found.dps } : {}),
    }
  )
}
