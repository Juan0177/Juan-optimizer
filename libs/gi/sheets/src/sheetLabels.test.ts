import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import { infoManager } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'

const localeDirs = [
  join(__dirname, '../../localization/assets/locales/en'),
  join(__dirname, '../../dm-localization/assets/locales/en'),
]
const files = new Map<string, unknown>()
const english = (ns: string): unknown => {
  if (!files.has(ns)) {
    const file = localeDirs
      .map((dir) => join(dir, `${ns}.json`))
      .find((f) => existsSync(f))
    files.set(ns, file ? JSON.parse(readFileSync(file, 'utf8')) : undefined)
  }
  return files.get(ns)
}

/** Every `<Translate ns key18>` in a sheet's documents, and the names its rows filed in `infoManager` */
function labels(value: unknown, out: [string, string][], seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  const v = value as Record<string, any>
  if ('operation' in v) {
    const name = infoManager[v['info']?.path]?.name
    if (name) labels(name, out, seen)
    return
  }
  if ('$$typeof' in v) {
    const { ns, key18, children } = v['props'] ?? {}
    if (typeof ns === 'string' && typeof key18 === 'string' && !children)
      out.push([ns, key18])
    labels(v['props'], out, seen)
    return
  }
  for (const child of Object.values(v)) labels(child, out, seen)
}

/** The English text of a label, or why it has none (a description's paragraphs are an object) */
function problem(ns: string, key18: string): string | undefined {
  const [space, key] = key18.includes(':') ? key18.split(':') : [ns, key18]
  const file = english(space)
  if (file === undefined) return 'no English file'
  const at = (path: string) =>
    path.split('.').reduce<unknown>((o, part) => (o as any)?.[part], file)
  // (plural keys: `stack` is `stack_one` / `stack_other`)
  const text = at(key) ?? at(`${key}_other`)
  if (text === undefined) return 'missing'
  if (typeof text === 'object') return undefined
  return String(text).trim() ? undefined : 'empty'
}

/**
 * Every label a sheet shows reads as English text: a missing key shows the raw key, an empty one a
 * blank row (rows labelled from the wrong or an unused game parameter, as Pingmo's and Qingping's
 * beta rows were). Fast and static: the sheets are walked, not rendered.
 */
describe('sheet labels', () => {
  it('resolve to English text on every character, weapon and artifact sheet', async () => {
    const { getCharSheet } = await import('./Characters')
    const { getWeaponSheet } = await import('./Weapons')
    const { getArtSheet } = await import('./Artifacts')
    const found: [string, string, string][] = []
    const check = (owner: string, documents: unknown) => {
      const out: [string, string][] = []
      labels(documents, out)
      for (const [ns, key18] of out) {
        const why = problem(ns, key18)
        if (why) found.push([owner, `${ns}:${key18}`, why])
      }
    }
    for (const key of allCharacterKeys)
      check(key, getCharSheet(key, 'F')?.talent)
    for (const key of allWeaponKeys) check(key, getWeaponSheet(key)?.document)
    for (const key of allArtifactSetKeys)
      check(
        key,
        ([1, 2, 4] as const).map((n) => getArtSheet(key)?.setEffectDocument(n))
      )
    expect([...new Set(found.map((f) => f.join(' · ')))]).toEqual([])
  })
})
