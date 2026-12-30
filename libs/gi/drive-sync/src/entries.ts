import { fieldsIn, isSameText } from './json'
import type { About } from './versions'

/** A database's entries: each storage key with its JSON */
export type Texts = ReadonlyMap<string, string>
/** `artifact`, `team`...: what an entry is of */
export const kindOf = (key: string) => key.slice(0, key.indexOf('_'))

/*
 * What a version of a database in Drive has: everything the player has made or changed. Not how each
 * device shows its lists (sorting, filters), except the teams' own order. What runs found goes to
 * Drive on its own (`runs.ts`).
 */
const KINDS = [
  'artifact',
  'weapon',
  'char',
  'charMeta',
  'team',
  'teamchar',
  'build',
  'buildTc',
  'optConfig',
  'generatedBuildList',
  'pandoGeneratedBuildList',
  'pandoOptConfig',
  'pandoTeam',
]
const DATA = new RegExp(`^(${KINDS.join('|')})_`)
export const META = 'dbMeta'
const TEAM_LIST = 'display_team'
const ORDER = 'teamOrder'

/** The entries of a database's storage that go to Drive */
export function syncedEntries(
  entries: Iterable<readonly [key: string, text: string]>
): Map<string, string> {
  const texts = new Map<string, string>()
  for (const [key, text] of entries)
    if (key === META || DATA.test(key)) texts.set(key, text)
    else if (key === TEAM_LIST) {
      const order = fieldsIn(text)[ORDER]
      if (Array.isArray(order) && order.length)
        texts.set(key, JSON.stringify({ [ORDER]: order }))
    }
  return texts
}

export type Changes = [key: string, text: string | null][]

/** What to change in a storage that has `now` for it to have `next` */
export function changesTo(
  next: Texts,
  now: Texts,
  stored: (key: string) => string | undefined
): Changes {
  const changes: Changes = []
  for (const key of new Set([...now.keys(), ...next.keys()])) {
    const text = next.get(key)
    if (isSameText(text, now.get(key))) continue
    if (key === TEAM_LIST) {
      const { [ORDER]: order = [] } = fieldsIn(text)
      const list = { ...fieldsIn(stored(key)), [ORDER]: order }
      changes.push([key, JSON.stringify(list)])
    } else changes.push([key, text ?? null])
  }
  return changes
}

/** Whether nothing is in it: a database as the site makes it */
export function isEmpty(texts: Texts) {
  for (const key of texts.keys()) if (DATA.test(key)) return false
  return true
}

export function hasSameTexts(a: Texts, b: Texts) {
  if (a.size !== b.size) return false
  for (const [key, text] of a) if (!isSameText(b.get(key), text)) return false
  return true
}

/** (its last edit is no change: it is set by a filter too) */
function metaOf(texts: Texts) {
  const { lastEdit, ...meta } = fieldsIn(texts.get(META))
  return JSON.stringify(meta)
}
export const hasSameMeta = (a: Texts, b: Texts) => metaOf(a) === metaOf(b)
export function hasSameData(a: Texts, b: Texts) {
  if (a.size !== b.size) return false
  for (const [key, text] of a) {
    const other = b.get(key)
    if (isSameText(text, other)) continue
    if (key !== META || other === undefined || !hasSameMeta(a, b)) return false
  }
  return true
}

export const lastEditOf = (texts: Texts) =>
  Number(fieldsIn(texts.get(META))['lastEdit']) || 0

export function aboutOf(texts: Texts): About {
  const count = (kind: string) => {
    let n = 0
    for (const key of texts.keys()) if (key.startsWith(kind)) n++
    return n
  }
  return {
    name: String(fieldsIn(texts.get(META))['name'] ?? ''),
    counts: {
      characters: count('char_'),
      artifacts: count('artifact_'),
      weapons: count('weapon_'),
      teams: count('team_') - variantsIn(texts),
    },
    lastEdit: lastEditOf(texts),
  }
}
/** The teams that the Teams page has under another one (as `TeamDataManager.isHiddenVersion`) */
function variantsIn(texts: Texts) {
  const field = '"versionOf":"'
  let n = 0
  for (const [key, text] of texts) {
    if (!key.startsWith('team_')) continue
    // (a team can be a megabyte: far quicker than a regular expression)
    const at = text.indexOf(field)
    if (at < 0) continue
    const start = at + field.length
    const team = text.slice(start, text.indexOf('"', start))
    if (texts.has(team) && !text.includes('"showInTeams":true')) n++
  }
  return n
}

/** For another slot: a database that was never given a name gets the one of its new place */
export function withoutDefaultName(texts: Texts): Map<string, string> {
  const { name, ...meta } = fieldsIn(texts.get(META))
  const isDefault = /^Database \d+$/.test(String(name))
  const next = isDefault ? meta : { name, ...meta }
  return new Map(texts).set(META, JSON.stringify(next))
}

/** `texts` as changed at `now` (a version gone back to is the newest there is) */
export function editedAt(texts: Texts, now: number): Map<string, string> {
  const meta = { ...fieldsIn(texts.get(META)), lastEdit: now }
  return new Map(texts).set(META, JSON.stringify(meta))
}
