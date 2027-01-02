// The released-only build (GO_RELEASED=1, published at stellaroptimizer.com): the beta site
// (gi-beta73.github.io) also shows unreleased characters, weapons and artifact sets from beta data;
// this build leaves them out entirely: their code, data, text and images. The list is
// beta-content.json. tools/site/beta-leak-scan.mjs checks the output.
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { normalizePath } from 'vite'

export type BetaContent = {
  /** the beta's name ("7.3 beta v4"): marked over share pictures that show beta content */
  label?: string
  characters: string[]
  weapons: string[]
  artifactSets: string[]
  /** the beta characters' page slugs ("danica" for /danica/, and aliases) */
  pageSlugs: string[]
  /** names the leak scan looks for, besides the keys */
  leakNames: string[]
  /** names released content can use too (so not scanned for), kept out of the changelog */
  otherNames?: string[]
  /**
   * released characters whose kits a beta changes (7.4's Enlightenment): their beta-only texts
   * (`lockedPassive`, `upgradedDescription`/`upgradedFields`, the manual `enlightened` strings) are
   * left out; the code gates the kit changes on `__GO_BETA_KITS__`
   */
  kitUpdates?: string[]
  /**
   * the lines a beta adds to the tables of such a character's talents, by talent (their numbers in
   * `skillParams`): the static pages of the released site leave them out, as they do its texts
   */
  kitRows?: Record<string, Record<string, number[]>>
  /**
   * released artifact sets whose 4-piece effect a beta extends (7.4's Enlightened effects): their
   * 4-piece text keeps its first paragraph, the live effect; the code gates the rest on
   * `__GO_BETA_KITS__`
   */
  setUpdates?: string[]
  /** a beta Stygian Onslaught season's id, and those of the bosses first in it */
  stygianSeasons?: number[]
  stygianBosses?: number[]
}

export function readBetaContent(file: string): BetaContent {
  return JSON.parse(readFileSync(file, 'utf8'))
}

export const betaKeys = (b: BetaContent) => [
  ...b.characters,
  ...b.weapons,
  ...b.artifactSets,
]

const stygianIds = (b: BetaContent) => [
  ...(b.stygianSeasons ?? []),
  ...(b.stygianBosses ?? []),
]

/**
 * A test for property names that belong to beta content: a beta key ("Danica") or a name that
 * contains one ("anastasyaA4", "char_Danica_gen"), or a beta Stygian season's or boss's id
 */
export function betaKeyTest(b: BetaContent) {
  const keys = new Set([...betaKeys(b), ...stygianIds(b).map(String)])
  const lower = betaKeys(b).map((k) => k.toLowerCase())
  return (name: string) =>
    keys.has(name) || lower.some((k) => name.toLowerCase().includes(k))
}

/** Deletes, at any depth, the properties `isBeta` names. Returns whether anything changed. */
export function stripBetaKeys(
  value: unknown,
  isBeta: (name: string) => boolean
): boolean {
  if (!value || typeof value !== 'object') return false
  let changed = false
  if (Array.isArray(value)) {
    for (const v of value) changed = stripBetaKeys(v, isBeta) || changed
    return changed
  }
  const obj = value as Record<string, unknown>
  for (const k of Object.keys(obj)) {
    if (isBeta(k)) {
      delete obj[k]
      changed = true
    } else changed = stripBetaKeys(obj[k], isBeta) || changed
  }
  return changed
}

const BETA_KIT_TEXT = new Set([
  'lockedPassive',
  'upgradedDescription',
  'upgradedFields',
  'enlightened',
])
/** Leaves of a released character's texts only what the live game has, its talents' tables too */
export function keepLive(
  key: string,
  texts: Partial<Record<string, { skillParams?: Record<string, string> }>>,
  { kitUpdates = [], kitRows = {} }: Pick<BetaContent, 'kitUpdates' | 'kitRows'>
) {
  stripKitUpdate(`char_${key}_gen.json`, texts, kitUpdates)
  for (const [talent, rows] of Object.entries(kitRows[key] ?? {}))
    for (const row of rows) delete texts[talent]?.skillParams?.[row]
}
/** Strips a kit-updated character's beta texts from its char_<Key>(_gen).json; true if any went */
export function stripKitUpdate(
  file: string,
  data: unknown,
  kitUpdates: readonly string[]
): boolean {
  const m = /^char_(\w+?)(_gen)?\.json$/.exec(file)
  if (!m || !kitUpdates.includes(m[1])) return false
  return stripBetaKeys(data, (k) => BETA_KIT_TEXT.has(k))
}

/** Cuts a beta-extended set's 4-piece text in artifact_<Key>_gen.json to its live first paragraph */
export function stripSetUpdate(
  file: string,
  data: unknown,
  setUpdates: readonly string[]
): boolean {
  const m = /^artifact_(\w+)_gen\.json$/.exec(file)
  if (!m || !setUpdates.includes(m[1])) return false
  const effects = (data as { setEffects?: Record<string, unknown> }).setEffects
  const text = effects?.['4']
  if (!effects || typeof text !== 'string') return false
  const live = text.split(/\\n|\n/)[0]
  if (live === text) return false
  effects['4'] = live
  return true
}

/** Leaves the beta seasons, and the bosses first in them, out of `stygianSeasons.gen.json` */
export function stripStygianSeasons(data: unknown, b: BetaContent): boolean {
  const ids = new Set(stygianIds(b))
  const out = data as { seasons: { id: number }[]; freezeImmune: number[] }
  const seasons = out.seasons.filter((s) => !ids.has(s.id))
  const freezeImmune = out.freezeImmune.filter((id) => !ids.has(id))
  const changed =
    seasons.length !== out.seasons.length ||
    freezeImmune.length !== out.freezeImmune.length
  Object.assign(out, { seasons, freezeImmune })
  return changed
}

/** The changelog's lines that name beta content are left out (the beta site keeps them) */
export function dropLinesNaming(entries: unknown, words: string[]): boolean {
  if (!Array.isArray(entries)) return false
  let changed = false
  for (const entry of entries)
    for (const [k, v] of Object.entries(entry as Record<string, unknown>))
      if (Array.isArray(v)) {
        const kept = v.filter(
          (line) => !words.some((w) => String(line).includes(w))
        )
        if (kept.length !== v.length) {
          ;(entry as Record<string, unknown>)[k] = kept
          changed = true
        }
      }
  return changed
}

/**
 * The simulator's sentences (simText.json, keyed by their English) that only beta content says: they
 * name it, or stand in no other source than a beta item's own file
 */
export function betaSentences(
  sentences: string[],
  b: BetaContent,
  sources: { file: string; text: string }[]
): string[] {
  const keys = new Set(betaKeys(b))
  const words = [...keys, ...b.leakNames, ...(b.otherNames ?? [])]
  const own = sources.filter((s) => keys.has(basename(s.file, '.ts')))
  const others = sources.filter((s) => !own.includes(s))
  return sentences.filter((sentence) => {
    if (words.some((w) => sentence.includes(w))) return true
    const pieces = sentence.split(/\{\{\d+\}\}/).filter((x) => x.trim())
    const saysIt = (s: { text: string }) =>
      pieces.every((x) => s.text.includes(x))
    return own.some(saysIt) && !others.some(saysIt)
  })
}

/** The engine's source files, without tests */
const engineSources = () => {
  const dir = resolve(import.meta.dirname, '../../engine/packages')
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((file) => normalizePath(file))
    .filter((file) => /\/src\/(?!.*tests?\/).*\.ts$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }))
}

/**
 * `locales: false` for the web workers' bundles: they get the same code changes, while the locale
 * folders are cleaned once, by the main build
 */
export function releasedOnlyPlugin(
  beta: BetaContent,
  { locales = true }: { locales?: boolean } = {}
): Plugin {
  const keys = new Set(betaKeys(beta))
  const imports = new Set([
    ...keys,
    ...(beta.stygianBosses ?? []).map((id) => `b${id}`),
  ])
  const isBeta = betaKeyTest(beta)
  // the registries list every item the same way: `import Danica from './Danica'`, then `Danica,`
  // (or `'Danica',` in the key lists)
  const importLine = /^import\s+(\w+)\s+from\s+['"][^'"]+['"];?\s*$/
  const entryLine = /^\s*['"]?(\w+)['"]?,\s*$/
  // data tables keyed by item, one complete entry per line: `  Danica: [24, 18],`,
  // `  AnastasyaSkill: { reset: 96, apply: [1, 0] },` (a key naming beta content)
  const keyedLine = /^\s*['"]?(\w+)['"]?\s*:\s*(.+),\s*$/
  const balanced = (s: string) => {
    let depth = 0
    for (const ch of s.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '')) {
      if ('([{'.includes(ch)) depth++
      else if (')]}'.includes(ch) && --depth < 0) return false
    }
    return depth === 0
  }
  const pageLink = new RegExp(
    `<a href="(?:${beta.pageSlugs.join('|')})/">[^<]*</a>\\s*·\\s*`,
    'g'
  )
  let outDir = ''
  return {
    name: 'go-released-only',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    transform(code, id) {
      const path = normalizePath(id).split('?')[0]
      if (!/\/(libs|engine)\//.test(path) || path.includes('/node_modules/'))
        return null
      // (the teams and rotations a beta adds and changes)
      if (path.endsWith('Beta.json')) return { code: '{}', map: null }
      if (path.endsWith('.json')) {
        const data = JSON.parse(code)
        let changed = stripBetaKeys(data, isBeta)
        if (path.endsWith('/stygianSeasons.gen.json'))
          changed = stripStygianSeasons(data, beta) || changed
        if (path.endsWith('/changelog/changelog.json'))
          changed =
            dropLinesNaming(data, [
              ...beta.characters,
              ...beta.leakNames,
              ...(beta.otherNames ?? []),
            ]) || changed
        return changed ? { code: JSON.stringify(data), map: null } : null
      }
      if (!/\.(ts|tsx)$/.test(path)) return null
      // a kit-updated character's icons: without the beta talents' art
      const assetChar = /\/assets\/src\/gen\/chars\/(\w+)\/index\.ts$/.exec(
        path
      )
      const kitUpdated = (beta.kitUpdates ?? []).includes(assetChar?.[1] ?? '')
      let out = code
        .split('\n')
        .filter((line) => {
          const m = importLine.exec(line) ?? entryLine.exec(line)
          if (
            m &&
            (imports.has(m[1]) || (kitUpdated && BETA_KIT_TEXT.has(m[1])))
          )
            return false
          const k = keyedLine.exec(line)
          return !(k && isBeta(k[1]) && balanced(k[2]))
        })
        .join('\n')
      // the char-cards art globs: without the beta characters' files
      out = out.replace(
        /import\.meta\.glob<string>\(\s*'\.\/(splash|splash-1024|art)\/\*\.webp'/g,
        (_, dir: string) =>
          `import.meta.glob<string>(${JSON.stringify([
            `./${dir}/*.webp`,
            ...beta.characters.map((k) => `!./${dir}/${k}.webp`),
          ])}`
      )
      return out === code ? null : { code: out, map: null }
    },
    transformIndexHtml(html) {
      return html.replace(pageLink, '')
    },
    // after the locale folders are copied (vite-plugin-static-copy writes them in writeBundle):
    // delete the beta items' text files, strip the beta entries from the others
    closeBundle() {
      const dir = join(outDir, 'assets/locales')
      if (!locales || !existsSync(dir)) return
      const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((rel) => rel.endsWith('.json'))
        .sort()
      // entries keyed by id, not by name (the game's glossary tooltips): those whose English text
      // names beta content go, in every language. (Judged once the beta keys are out: an entry that
      // only holds a beta key, as sheet.json's reactions hold the Polestar's Anastasya line, stays.)
      const words = [...keys, ...beta.leakNames]
      const byId = new Map<string, Set<string>>()
      for (const rel of files.filter((r) => /^en[/\\]/.test(r))) {
        const data = JSON.parse(readFileSync(join(dir, rel), 'utf8'))
        stripBetaKeys(data, isBeta)
        stripKitUpdate(basename(rel), data, beta.kitUpdates ?? [])
        stripSetUpdate(basename(rel), data, beta.setUpdates ?? [])
        const ids = Object.keys(data).filter((id) => {
          const text = JSON.stringify(data[id])
          return words.some((w) => text.includes(w))
        })
        if (ids.length) byId.set(basename(rel), new Set(ids))
      }
      const sources = files.some((rel) => basename(rel) === 'simText.json')
        ? engineSources()
        : []
      for (const rel of files) {
        const file = join(dir, rel)
        if (isBeta(basename(rel, '.json'))) {
          rmSync(file)
          continue
        }
        const data = JSON.parse(readFileSync(file, 'utf8'))
        let changed = stripBetaKeys(data, isBeta)
        changed =
          stripKitUpdate(basename(rel), data, beta.kitUpdates ?? []) || changed
        changed =
          stripSetUpdate(basename(rel), data, beta.setUpdates ?? []) || changed
        const beyond =
          basename(rel) === 'simText.json'
            ? betaSentences(Object.keys(data), beta, sources)
            : (byId.get(basename(rel)) ?? [])
        for (const id of beyond)
          if (id in data) {
            delete data[id]
            changed = true
          }
        if (changed) writeFileSync(file, JSON.stringify(data))
      }
    },
  }
}
