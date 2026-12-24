import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { gcsimCharacterName } from '../../gcsimExport'
import { GCSIM_NAMES } from '../../gcsimNames'
import { gcsimRotation } from '../../gcsimRotation'
import { bodyActs, hasLiveField } from '../../gcsimScope'
import { type GcsimStmt, parseGcsimScript } from '../../gcsimScript'
import { parseRotation } from '../../parse'
import { templateProblems } from '../../templateProblems'

// juanlab: one database entry to one library entry (rotationLibrary.tool.test.ts)
const PER_TEAM = 3
const LEAST_SECONDS = 5

export type Constellations = Partial<Record<CharacterKey, number>>
export interface Entry {
  members: CharacterKey[]
  main: CharacterKey
  text: string
  opener?: string
  seconds: number
  constellations: Constellations
  dps: number
  source: { name: 'KQM database'; url: string; author: string }
}

/** A database entry: untrusted, every field checked before use */
export interface Raw {
  _id?: unknown
  config?: unknown
  submitter?: unknown
  summary?: {
    char_names?: unknown
    target_count?: unknown
    mean_dps_per_target?: unknown
  }
}

const BY_NAME = new Map<string, CharacterKey>(
  allCharacterKeys.flatMap((key) =>
    (['F', 'M'] as const).map(
      (gender) => [gcsimCharacterName(key, gender), key] as const
    )
  )
)
const keyOf = (name: string): CharacterKey | undefined =>
  BY_NAME.get(name) ??
  (Object.hasOwn(GCSIM_NAMES, name) ? GCSIM_NAMES[name] : undefined)

/** Each member's "cons=<n>" on its character line; none when a line is missing */
export function constellationsOf(config: string, members: CharacterKey[]) {
  const found: Constellations = {}
  for (const [, name, cons] of config.matchAll(
    /^[ \t]*([a-z]+)[ \t]+char\b[^;\n]*?\bcons=([0-6])\b/gim
  )) {
    const key = keyOf(name.toLowerCase())
    if (key) found[key] = Number(cons)
  }
  return members.every((key) => found[key] !== undefined) ? found : undefined
}

/** How many choices on the fight's state a switch or an if / else if chain makes */
function choices(s: GcsimStmt): number {
  if (s.kind === 'switch')
    return s.cases.filter((c) => c.values?.some(hasLiveField)).length
  if (s.kind !== 'if') return 0
  const [next, ...rest] = s.otherwise
  return (
    (hasLiveField(s.cond) ? 1 : 0) + (next && !rest.length ? choices(next) : 0)
  )
}

/**
 * Whether the script's main loop (picked as gcsimRotation picks it) does one of several things
 * each pass, as the fight allows: one pass of it, which the conversion plays, is no rotation
 */
function isPriorityLoop(config: string) {
  const top = parseGcsimScript(config).body
  const fns = new Map(
    top.flatMap((s) => (s.kind === 'fn' ? [[s.name, s] as const] : []))
  )
  const loop = top.findLast(
    (s): s is Extract<GcsimStmt, { kind: 'for' | 'while' }> =>
      (s.kind === 'for' || s.kind === 'while') &&
      bodyActs(s.body, fns) &&
      !(s.cond && hasLiveField(s.cond))
  )
  const acting = loop?.body.filter((s) => bodyActs([s], fns)) ?? []
  return acting.length === 1 && choices(acting[0]) >= 2
}

export const bump = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1)
/** A note or warning without its line's own numbers and words, to count its kind */
export const kindOf = (text: string) =>
  text.replace(/"[^"]*"/g, '"…"').replace(/\d+(\.\d+)?/g, 'N')

/** The submitter's name, kept to plain characters; none when it is only an account id */
function authorOf(submitter: unknown) {
  const author = String(submitter ?? '')
    .replace(/[^\w .-]/g, '')
    .slice(0, 40)
  return /^\d+$/.test(author) ? '' : author
}

export function convert(
  raw: Raw,
  details: Map<string, number>
): Entry | string {
  const { _id: id, config, summary } = raw
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(id))
    return 'bad id'
  const names = summary?.char_names
  if (typeof config !== 'string' || !Array.isArray(names)) return 'no config'
  if (names.length !== 4) return 'not 4 characters'
  const members = names.map((n) => keyOf(String(n))) as CharacterKey[]
  if (members.some((k) => !k) || new Set(members).size !== 4)
    return 'unknown character'
  if (summary?.target_count !== 1) return 'not 1 target'
  const dps = summary.mean_dps_per_target
  if (typeof dps !== 'number' || !(dps > 0)) return 'no dps'
  const constellations = constellationsOf(config, members)
  if (!constellations) return 'no constellations'
  if (isPriorityLoop(config)) return 'priority loop'
  const rotationMembers = members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const { rotation, opener, notes } = gcsimRotation(config, rotationMembers)
  if (notes.length) {
    for (const kind of new Set(notes.map((n) => kindOf(n.text))))
      bump(details, `note: ${kind}`)
    return 'conversion notes'
  }
  if (!rotation) return 'empty rotation'
  const written = [rotation, opener].flatMap(
    (text) => parseRotation(text, rotationMembers).steps
  )
  const acts = (key: CharacterKey) =>
    written.some((s) => s.characterKey === key && s.actions.length)
  if (!members.every(acts)) return 'a member never acts'
  const { problems, seconds, fieldFrames } = templateProblems({
    members,
    text: rotation,
    opener: opener || undefined,
    checked: { constellations },
  })
  if (problems.length) {
    for (const kind of new Set(problems.map(kindOf)))
      bump(details, `play: ${kind}`)
    return 'does not play clean'
  }
  if (seconds < LEAST_SECONDS) return 'under 5 s'
  const onField = (key: CharacterKey) => fieldFrames[key] ?? 0
  return {
    members,
    main: members.reduce((a, b) => (onField(b) > onField(a) ? b : a)),
    text: rotation,
    ...(opener && { opener }),
    seconds: Math.round(seconds * 100) / 100,
    constellations,
    dps: Math.round(dps),
    source: {
      name: 'KQM database',
      url: `https://db.kqm.gg/db/${id}`,
      author: authorOf(raw.submitter),
    },
  }
}

export const teamId = (members: readonly CharacterKey[]) =>
  [...members].sort().join('|')
const totalCons = (e: Entry) =>
  e.members.reduce((n, k) => n + (e.constellations[k] ?? 0), 0)

/** One per constellation set, highest dps first; the cheapest set is never crowded out */
export function keptOfTeam(entries: Entry[]) {
  const sets = new Map<string, Entry>()
  for (const e of [...entries].sort(
    (a, b) => b.dps - a.dps || a.source.url.localeCompare(b.source.url)
  )) {
    const set = [...e.members]
      .sort()
      .map((k) => e.constellations[k])
      .join()
    if (!sets.has(set)) sets.set(set, e)
  }
  const list = [...sets.values()]
  const top = list.slice(0, PER_TEAM)
  const cheapest = list.reduce((a, b) => (totalCons(b) < totalCons(a) ? b : a))
  if (!top.includes(cheapest)) top[PER_TEAM - 1] = cheapest
  return top
}
