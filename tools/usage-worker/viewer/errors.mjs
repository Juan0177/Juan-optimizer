// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The errors the site's pages sent: one entry for the same error of every build and visit.
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { hash, plainMessage } from '../../../libs/gi/usage/src/post.ts'
import { isOf } from './numbers.mjs'
import { daysUpTo } from './store.mjs'

/** The worst first */
const KINDS = Object.keys(names.problems)
const MAX_CASES = 30

/** What a step of a visit can be, and its words */
const STEPS = new Map([
  ...Object.entries(names.pages).map(([name, label]) => [
    name,
    { kind: 'page', label },
  ]),
  ...Object.values(names.uses).flatMap((uses) =>
    Object.entries(uses).map(([name, label]) => [name, { kind: 'use', label }])
  ),
  ...Object.entries(names.runs).map(([name, label]) => [
    `run ${name}`,
    { kind: 'run', label },
  ]),
  ['stopped', { kind: 'use', label: 'The last sign of life' }],
])
/** `166 write-rotation`: a step, and at which second of the visit */
function stepOf(step) {
  const [, at, name] = step.match(/^(\d+) (.*)$/) ?? ['', 0, step]
  return {
    at: Number(at),
    ...(STEPS.get(name) ?? { kind: 'use', label: name }),
  }
}

export const compareVersions = (a, b) =>
  a.localeCompare(b, 'en', { numeric: true })

/** A built file's name without its hash */
const withoutHash = (name) => name.replace(/-[\w-]{8}(\.\w+)$/, '$1')

/** An error's own class: Firefox has it on top of the stack, the others leave it out */
const OWN_CLASS = /^(export )?class \w+ extends \w*Error\b|^super\(/

/** Which error it is: its words, and the first places of ours it went through, whatever the build */
function errorKey(message, places) {
  const words = plainMessage(message.replace(/[\w.~-]+-[\w-]{8}\.\w+/g, '#'))
  const ours = places.filter(
    ({ isOurs, code = '' }) => isOurs && !OWN_CLASS.test(code)
  )
  const through = ours.length
    ? ours.map(({ file, within }) => `${file} ${within}`)
    : places.map(({ script = '' }) => withoutHash(script))
  return hash([words, ...through.slice(0, 2)].join('\n'))
}

/** In how many visits each value is, the most first; `valuesIn(row)`: one, or a list */
function ranked(rows, valuesIn) {
  const visits = new Map()
  for (const row of rows)
    for (const value of [valuesIn(row)].flat().filter(Boolean)) {
      if (!visits.has(value)) visits.set(value, new Set())
      visits.get(value).add(row.visit)
    }
  return [...visits]
    .map(([name, its]) => ({ name, visits: its.size }))
    .sort((a, b) => b.visits - a.visits)
}

/**
 * `placesOf`: the places (`stackReader`) of an error's stack, or of its `components`. `marks`: what
 * was done about each error, by key ({ status, version }): one fixed or without a known cause is back
 * when it comes in a later version than there was then.
 */
export function errorList(
  { visits, cases, problems },
  { days, site, placesOf, marks = {} },
  now = Date.now()
) {
  const period = daysUpTo(now, days)
  const [from] = period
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
      ['done', 'unexplained'].includes(mark?.status) &&
      compareVersions(versions.at(-1), mark.version) > 0
    const kind = KINDS.find((kind) => all.some((x) => x.kind === kind))
    const words = ranked(all, (x) => problems[x.problem].message)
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
      pages: ranked(all, (x) => names.pages[x.page]),
      running: ranked(all, (x) => x.running.map((y) => names.runs[y])),
      browsers: ranked(all, (x) => x.browser),
      systems: ranked(all, (x) => x.os),
      devices: ranked(all, (x) => names.devices[x.device]),
      sites: ranked(all, (x) => x.site),
      /** In how many visits on each day of the period */
      days: period.map(
        (day) =>
          new Set(all.filter((x) => x.day === day).map((x) => x.visit)).size
      ),
      cases: all.slice(0, MAX_CASES).map((x) => ({
        ...{ day: x.day, version: x.version, site: x.site, times: x.times },
        ...{ browser: x.browser, os: x.os, country: x.country },
        ...{ device: names.devices[x.device], page: names.pages[x.page] },
        ...{ heap: x.heap, limit: x.heap_limit },
        ...{ memory: x.memory, cores: x.cores },
        steps: x.trail.map(stepOf),
      })),
    }
  })
}
