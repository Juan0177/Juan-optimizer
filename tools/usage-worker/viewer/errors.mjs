// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The errors the site's pages sent: one entry for the same error of every build and visit.
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { hash, plainMessage } from '../../../libs/gi/usage/src/post.ts'
import { isOf } from './numbers.mjs'
import { daysUpTo } from './store.mjs'

/** The worst first */
const KINDS = Object.keys(names.problems)
const MAX_CASES = 30

export const compareVersions = (a, b) =>
  a.localeCompare(b, 'en', { numeric: true })

/** A built file's name without its hash */
const withoutHash = (name) => name.replace(/-[\w-]{8}(\.\w+)$/, '$1')

/** Which error it is: its words, and the first places of ours it went through, whatever the build */
function errorKey(message, places) {
  const words = plainMessage(message.replace(/[\w.~-]+-[\w-]{8}\.\w+/g, '#'))
  const ours = places.filter(({ isOurs }) => isOurs)
  const through = ours.length
    ? ours.map(({ file, within }) => `${file} ${within}`)
    : places.map(({ script = '' }) => withoutHash(script))
  return hash([words, ...through.slice(0, 2)].join('\n'))
}

/** How many of a list have each value, the most first */
function ranked(values) {
  const counts = Map.groupBy(values.filter(Boolean), (value) => value)
  return [...counts]
    .map(([name, its]) => ({ name, visits: its.length }))
    .sort((a, b) => b.visits - a.visits)
}

/**
 * `placesOf`: the places (`stackReader`) of an error's stack, or of its `components`. `marks`: what
 * was done about each error, by key ({ status, version }): one marked done is back when it comes in
 * a later version than there was then.
 */
export function errorList(
  { visits, cases, problems },
  { days, site, placesOf, marks = {} },
  now = Date.now()
) {
  const [from] = daysUpTo(now, days)
  const visitOf = new Map(visits.filter(isOf(site)).map((x) => [x.id, x]))
  const its = cases.filter(
    (x) => x.day >= from && visitOf.has(x.visit) && problems[x.problem]
  )
  const read = new Map()
  for (const id of new Set(its.map((x) => x.problem))) {
    const places = placesOf(problems[id])
    read.set(id, { places, key: errorKey(problems[id].message, places) })
  }
  const groups = Map.groupBy(its, (x) => read.get(x.problem).key)
  return [...groups].map(([key, rows]) => {
    const all = rows
      .map((row) => ({
        ...visitOf.get(row.visit),
        ...row,
        // (a visit goes on in the next version when its page updates)
        version: problems[row.problem].version,
      }))
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    const versions = [...new Set(all.map((x) => x.version))].sort(
      compareVersions
    )
    const texts = [...new Set(all.map((x) => x.problem))]
      .map((id) => problems[id])
      .sort((a, b) => compareVersions(b.version, a.version))
    // (the newest that says where)
    const shown =
      texts.find(({ id }) => read.get(id).places.some((x) => x.isOurs)) ??
      texts[0]
    const components = texts.find((x) => x.components)
    const mark = marks[key]
    const isBack =
      mark?.status === 'done' &&
      compareVersions(versions.at(-1), mark.version) > 0
    const kind = KINDS.find((kind) => all.some((x) => x.kind === kind))
    const words = ranked(all.map((x) => problems[x.problem].message))
    return {
      key,
      status: isBack ? 'back' : (mark?.status ?? 'new'),
      kind,
      kindName: names.problems[kind],
      message: shown.message,
      /** The same with other numbers or files in it */
      messages: words.length > 1 ? words.slice(0, 12) : [],
      visits: new Set(all.map((x) => x.visit)).size,
      times: all.reduce((sum, x) => sum + x.times, 0),
      first: all.at(-1).day,
      last: all[0].day,
      versions,
      version: shown.version,
      places: read.get(shown.id).places,
      components: components ? placesOf(components, 'components') : [],
      pages: ranked(all.map((x) => names.pages[x.page])),
      running: ranked(all.flatMap((x) => x.running.map((y) => names.runs[y]))),
      browsers: ranked(all.map((x) => x.browser)),
      systems: ranked(all.map((x) => x.os)),
      devices: ranked(all.map((x) => names.devices[x.device])),
      sites: ranked(all.map((x) => x.site)),
      cases: all.slice(0, MAX_CASES).map((x) => ({
        ...{ day: x.day, version: x.version, site: x.site, times: x.times },
        ...{ browser: x.browser, os: x.os, country: x.country },
        ...{ device: names.devices[x.device], page: names.pages[x.page] },
        ...{ heap: x.heap, memory: x.memory, cores: x.cores, trail: x.trail },
      })),
    }
  })
}
