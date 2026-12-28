// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// What the viewer (tools/site/feedback-viewer.mjs) and tools/site/errors.mjs show of the usage
// Worker's database, and what was done about each error.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { compareVersions, errorList } from './errors.mjs'
import { usageNumbers } from './numbers.mjs'
import { stackReader } from './stacks.mjs'
import { readUsage, wranglerQuery } from './store.mjs'

const STATE = join(homedir(), '.config', 'stellar-feedback')
/** How old what was read may be, unless a newer one is asked for */
const REFRESH_MS = 15 * 60_000
const I18N = join(import.meta.dirname, '../../../libs/gi/i18n/src/i18n.ts')

/** The languages the site has */
export const siteLanguages = () =>
  readFileSync(I18N, 'utf8')
    .match(/languageCodeList = \[([^\]]*)\]/)[1]
    .match(/\w+/g)

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}
function writeJson(file, value, space) {
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, JSON.stringify(value, null, space))
}

/** `where`: wrangler's `--remote` or `--local` store */
export function createReports(where) {
  const cache = join(STATE, where === '--local' ? 'usage-local' : 'usage')
  const marksFile = join(cache, 'marks.json')
  const placesFile = join(cache, 'places.json')
  const query = wranglerQuery(where)
  const languages = siteLanguages()
  const readStack = stackReader({})
  let data
  let readAt = 0
  let error
  let loading

  /**
   * What is known already is shown at once, an old one read again meanwhile. `wants`: `refresh` a
   * new one now, `settled` the one being read.
   */
  async function read(wants) {
    if (wants === 'refresh' || Date.now() - readAt >= REFRESH_MS) start()
    if (wants || !data) await loading
  }
  function start() {
    loading ??= readUsage({
      query,
      cache: where === '--local' ? undefined : cache,
    })
      .then((found) => {
        data = found
        readAt = Date.now()
        error = undefined
      })
      .catch((e) => {
        error = e.message
      })
      .finally(() => {
        loading = undefined
      })
  }

  /** An error's places, kept once they are known: a source map takes a second to read */
  function placesReader() {
    const kept = readJson(placesFile)
    const used = {}
    return {
      placesOf(problem, part = 'stack') {
        const key = `${problem.id} ${part}`
        const places = kept[key] ?? readStack(problem[part], problem.version)
        if (places.some(({ code }) => code)) used[key] = places
        return places
      },
      keep() {
        const inUse = Object.entries(kept).filter(
          ([key]) => data.problems[key.split(' ')[0]]
        )
        writeJson(placesFile, { ...Object.fromEntries(inUse), ...used })
      },
    }
  }

  return {
    read,
    async usage(filters, wants) {
      await read(wants)
      return {
        ...{ error, readAt, where, isReading: !!loading },
        numbers: data && usageNumbers(data, filters, languages),
      }
    },
    async errors(filters, wants) {
      await read(wants)
      const reader = placesReader()
      const marks = readJson(marksFile)
      const errors = data && errorList(data, { ...filters, ...reader, marks })
      if (errors) reader.keep()
      return {
        error,
        readAt,
        where,
        isReading: !!loading,
        errors: errors ?? [],
        kinds: names.problems,
      }
    },
    /** What was done about an error: `seen`, `done`, `ignored`, or `new` again */
    async mark(key, status) {
      await read()
      const marks = readJson(marksFile)
      const version = (data?.visits ?? [])
        .map((visit) => visit.version)
        .sort(compareVersions)
        .at(-1)
      if (status === 'new') delete marks[key]
      else marks[key] = { status, version, at: new Date().toISOString() }
      writeJson(marksFile, marks, 1)
    },
  }
}
