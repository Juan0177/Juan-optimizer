// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// What the viewer (tools/site/feedback-viewer.mjs) and tools/site/errors.mjs show of the usage
// Worker's database, and what was done about each error.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { compareVersions, errorList } from './errors.mjs'
import { LINKS, linkNumbers } from './links.mjs'
import { isOf, usageNumbers } from './numbers.mjs'
import { reading } from './reading.mjs'
import { stackReader } from './stacks.mjs'
import { daysUpTo, readNewUsage, wranglerQuery } from './store.mjs'

const STATE = join(homedir(), '.config', 'stellar-feedback')
const I18N = join(import.meta.dirname, '../../../libs/gi/i18n/src/i18n.ts')

/** The last hours are read more often than the last days */
const HOURS_MAX_AGE = 5 * 60_000
/** Counting the short links goes through all of them */
const LINKS_MAX_AGE = 60 * 60_000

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
  /** The numbers of each choice, until newer visits are read: 90 days take half a second */
  let numbersOf = new Map()
  const reads = reading(async () => {
    data = await readNewUsage({
      query,
      cache: where === '--local' ? undefined : cache,
      last: data,
    })
    numbersOf = new Map()
  })
  const read = (wants, maxAge) => reads.ask(wants, !!data, maxAge)
  const queryLinks = wranglerQuery(where, 'share')
  let links
  const linkReads = reading(async () => {
    ;[links] = await queryLinks(LINKS)
  })

  /** An error's places, kept once they are known: a source map takes a second to read */
  function placesReader() {
    const kept = readJson(placesFile)
    const used = {}
    return {
      placesOf(problem, part = 'stack') {
        const key = `${problem.id} ${part}`
        // (kept before places had the lines around them: read once more)
        const isWhole = kept[key]?.every((x) => !x.isOurs || x.around)
        const places = isWhole
          ? kept[key]
          : readStack(problem[part], problem.version)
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
      const isLinksKnown = !!links || !!linkReads.state().error
      await Promise.all([
        read(wants, filters.hours ? HOURS_MAX_AGE : undefined),
        linkReads.ask(wants, isLinksKnown, LINKS_MAX_AGE),
      ])
      const choice = JSON.stringify(filters)
      if (data && !numbersOf.has(choice))
        numbersOf.set(choice, usageNumbers(data, filters, languages))
      const numbers = numbersOf.get(choice)
      const state = reads.state()
      const { error, isReading } = linkReads.state()
      return {
        ...{ where, ...state, isReading: state.isReading || isReading },
        numbers: numbers && {
          ...numbers,
          links: { ...(links && linkNumbers(links, filters)), error },
        },
      }
    },
    async errors(filters, wants) {
      await read(wants)
      const reader = placesReader()
      const marks = readJson(marksFile)
      const errors = data && errorList(data, { ...filters, ...reader, marks })
      if (errors) reader.keep()
      const [from] = daysUpTo(Date.now(), filters.days)
      return {
        ...{ where, ...reads.state() },
        /** (none while they are not known: the first reading failed) */
        errors,
        kinds: names.problems,
        /** Of all visits in these days */
        visits: data?.visits.filter(
          (x) => x.day >= from && isOf(filters.site)(x)
        ).length,
      }
    },
    /** What was done about an error: `seen`, `done`, `ignored`, or `new` again */
    async mark(key, status) {
      await read()
      if (!data) throw new Error(reads.state().error)
      const marks = readJson(marksFile)
      const version = data.visits
        .map((visit) => visit.version)
        .sort(compareVersions)
        .at(-1)
      if (status === 'new') delete marks[key]
      else marks[key] = { status, version, at: new Date().toISOString() }
      writeJson(marksFile, marks, 1)
    },
  }
}
