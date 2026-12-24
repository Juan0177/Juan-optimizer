import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { gcsimCharacterName } from '../../gcsimExport'
import { GCSIM_NAMES } from '../../gcsimNames'
import { gcsimRotation } from '../../gcsimRotation'
import { parseRotation } from '../../parse'
import { templateProblems } from '../templateChecks'

// juanlab: writes the site's rotation library from KQM's database pages (tools/rotation-library)
const IN = process.env['ROTATION_LIBRARY_IN']
const OUT = process.env['ROTATION_LIBRARY_OUT']
const PER_TEAM = 3

type Constellations = Partial<Record<CharacterKey, number>>
interface Entry {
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
interface Raw {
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
function constellationsOf(config: string, members: CharacterKey[]) {
  const found: Constellations = {}
  for (const [, name, cons] of config.matchAll(
    /^[ \t]*([a-z]+)[ \t]+char\b[^;\n]*?\bcons=([0-6])\b/gim
  )) {
    const key = keyOf(name.toLowerCase())
    if (key) found[key] = Number(cons)
  }
  return members.every((key) => found[key] !== undefined) ? found : undefined
}

const bump = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1)
/** A note or warning without its line's own numbers and words, to count its kind */
const kindOf = (text: string) =>
  text.replace(/"[^"]*"/g, '"…"').replace(/\d+(\.\d+)?/g, 'N')

function convert(raw: Raw, details: Map<string, number>): Entry | string {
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
  const { problems, seconds } = templateProblems({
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
  const { steps } = parseRotation(rotation, rotationMembers)
  const actions = (key: CharacterKey) =>
    steps
      .filter((s) => s.characterKey === key)
      .reduce((n, s) => n + s.actions.length, 0)
  return {
    members,
    main: members.reduce((a, b) => (actions(b) > actions(a) ? b : a)),
    text: rotation,
    ...(opener && { opener }),
    seconds: Math.round(seconds * 100) / 100,
    constellations,
    dps: Math.round(dps),
    source: {
      name: 'KQM database',
      url: `https://db.kqm.gg/db/${id}`,
      author: String(raw.submitter ?? '')
        .replace(/[^\w .-]/g, '')
        .slice(0, 40),
    },
  }
}

const teamId = (members: readonly CharacterKey[]) =>
  [...members].sort().join('|')
const totalCons = (e: Entry) =>
  e.members.reduce((n, k) => n + (e.constellations[k] ?? 0), 0)

/** One per constellation set, highest dps first; the cheapest set is never crowded out */
function keptOfTeam(entries: Entry[]) {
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

describe('rotation library from the KQM database', () => {
  it.skipIf(!IN)('converts the pages and keeps what plays clean', async () => {
    const dir = IN as string
    const raws = readdirSync(dir)
      .filter((f) => /^page-\d+\.json$/.test(f))
      .sort((a, b) => Number(a.slice(5, -5)) - Number(b.slice(5, -5)))
      .flatMap(
        (f) =>
          (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { data: Raw[] })
            .data
      )
    const dropped = new Map<string, number>()
    const details = new Map<string, number>()
    const seen = new Set<unknown>()
    const teams = new Map<string, Entry[]>()
    let clean = 0
    for (const [i, raw] of raws.entries()) {
      // (a turn for the runner's messages: the whole database takes over a minute)
      if (i % 100 === 0) await new Promise((resolve) => setTimeout(resolve))
      if (seen.has(raw._id)) {
        bump(dropped, 'repeated id')
        continue
      }
      seen.add(raw._id)
      let result: Entry | string
      try {
        result = convert(raw, details)
      } catch (error) {
        bump(details, `threw: ${kindOf(String(error))}`)
        result = 'threw'
      }
      if (typeof result === 'string') {
        bump(dropped, result)
        continue
      }
      clean++
      const key = `${result.main}/${teamId(result.members)}`
      teams.set(key, [...(teams.get(key) ?? []), result])
    }
    const library: Record<string, Record<string, Entry[]>> = {}
    let kept = 0
    for (const key of [...teams.keys()].sort()) {
      const [main, id] = key.split('/')
      const list = keptOfTeam(teams.get(key) as Entry[])
      kept += list.length
      library[main] ??= {}
      library[main][id] = list
    }
    const mains = Object.keys(library)
    const played = new Set(
      [...teams.values()].flatMap((list) => list.flatMap((e) => e.members))
    )
    const sorted = (counts: Map<string, number>) =>
      [...counts].sort((a, b) => b[1] - a[1])
    console.log(
      JSON.stringify(
        {
          read: raws.length,
          clean,
          kept,
          teams: new Set([...teams.keys()].map((k) => k.split('/')[1])).size,
          mains: mains.length,
          membersWithoutTeamAsMain: [...played].filter((k) => !library[k]),
          dropped: sorted(dropped),
          details: sorted(details).slice(0, 60),
        },
        null,
        1
      )
    )
    if (OUT) writeFileSync(OUT, `${JSON.stringify(library)}\n`)
    expect(kept).toBeGreaterThan(0)
  })
})
