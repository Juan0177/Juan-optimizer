// biome-ignore lint/style/noRestrictedImports: Wrangler bundles this and knows no aliases
import { GAME_NAMES } from '../../../libs/gi/usage/src/gameNames'
// biome-ignore lint/style/noRestrictedImports: Wrangler bundles this and knows no aliases
import names from '../../../libs/gi/usage/src/names.json'
import {
  cleanText,
  GUIDE_NUMBERS,
  type GuideNumber,
  type GuideText,
  hash,
  languageOf,
  MAX_MESSAGE,
  MAX_PLACES,
  MAX_SECONDS_LISTED,
  MAX_STACK,
  problemKey,
  // biome-ignore lint/style/noRestrictedImports: Wrangler bundles this and knows no aliases
} from '../../../libs/gi/usage/src/post'

/** A run's counts, as `RunCount` of the page */
export interface Run {
  started: number
  done?: number | undefined
  stopped?: number | undefined
  failed?: Record<string, number> | undefined
  seconds?: number[] | undefined
}

export interface Visit {
  id: string
  n: number
  version: string
  build: string
  lang: string
  shown: string
  isTranslated: boolean
  /** '' from a page that did not start */
  device: string
  source: string
  hadData?: boolean
  firsts: string[]
  steps: string[]
  seconds: number
  pages: Record<string, [times: number, seconds: number]>
  uses: Record<string, number>
  runs: Record<string, Run>
}

export interface Problem {
  /** The same error of the same build */
  id: string
  kind: string
  message: string
  stack: string
  components: string
  times: number
  page: string
  running: string[]
  trail: string[]
  heap: number | undefined
  limit: number | undefined
  memory: number | undefined
  cores: number | undefined
}

const known = (named: object) => new Set(Object.keys(named))
const PAGES = known(names.pages)
const USES = new Set(
  Object.values(names.uses).flatMap((group) => Object.keys(group))
)
const RUNS = known(names.runs)
const WHYS = known(names.whys)
const KINDS = known(names.problems)
const STEPS = known(names.steps)
const FIRSTS = known(names.firsts)
const GUESTS = known(names.guests)
const DEVICES = known(names.devices)
const HOSTS = known(names.hosts)
const TOOLS = known(names.tools)
const TOOL_WHYS = known(names.toolWhys)
/** What Node calls the systems it runs on, as the site's visitors have them */
const SYSTEMS = new Set(['macOS', 'Windows', 'Linux'])
/** What a trail's entries are made of: names, and how a run went */
const TRAIL = new Set([
  ...PAGES,
  ...USES,
  ...RUNS,
  ...WHYS,
  'run',
  'done',
  'stopped',
  'failed',
])

const DAY = 86_400
const MAX_TIMES = 100_000
const MAX_PROBLEMS = 10
const MAX_TRAIL = 12

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const amount = (value: unknown, max = MAX_TIMES) =>
  typeof value === 'number' && value > 0 ? Math.min(Math.round(value), max) : 0

/** Only a text of that form: none of these fields may hold any other */
const formed = (value: unknown, form: RegExp) =>
  typeof value === 'string' && form.test(value) ? value : ''

const listed = (value: unknown, names: ReadonlySet<string>) =>
  Array.isArray(value)
    ? [...new Set(value.filter((name): name is string => names.has(name)))]
    : []

/** Of an object by name, the known names with something in them */
function byName<T>(
  value: unknown,
  names: ReadonlySet<string>,
  read: (value: unknown) => T | undefined
): Record<string, T> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, v]) => {
      const found = names.has(name) ? read(v) : undefined
      return found ? [[name, found]] : []
    })
  )
}

const timesOf = (value: unknown) => amount(value) || undefined

function pageOf(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value)) return undefined
  const times = amount(value[0])
  return times ? [times, amount(value[1], DAY)] : undefined
}

function runOf(value: unknown, whys = WHYS): Run | undefined {
  if (!isRecord(value)) return undefined
  const failed = byName(value['failed'], whys, timesOf)
  const run: Run = {
    started: amount(value['started']),
    done: timesOf(value['done']),
    stopped: timesOf(value['stopped']),
    failed: Object.keys(failed).length ? failed : undefined,
    seconds: Array.isArray(value['seconds'])
      ? value['seconds']
          .filter((s): s is number => typeof s === 'number' && s >= 0)
          .slice(0, MAX_SECONDS_LISTED)
          .map((s) => Math.min(Math.round(s * 10) / 10, DAY))
      : undefined,
  }
  return run.started || run.done || run.stopped || run.failed ? run : undefined
}

const LANGUAGE = /^[a-z]{2,3}(-[a-z\d]{1,8}){0,3}$/i
/** A site, or an app's name for itself */
const SOURCE = /^[a-z\d][a-z\d.-]{2,80}(:\d+)?$/

/** What a page told of its visit, with nothing in it but known names, numbers and short codes */
export function visitOf(value: unknown): Visit | undefined {
  if (!isRecord(value)) return undefined
  const id = formed(value['id'], /^[0-9a-f]{12,40}$/)
  const n = amount(value['n'], 10_000)
  if (!id || !n) return undefined
  const { hadData } = value
  return {
    id,
    n,
    version: formed(value['version'], /^[\w.-]{1,20}$/),
    build: formed(value['build'], /^[\w.-]{1,40}$/),
    lang: languageOf(formed(value['lang'], LANGUAGE)),
    shown: formed(value['shown'], /^[a-z]{2,3}$/),
    isTranslated: value['isTranslated'] === true,
    device: listed([value['device']], DEVICES)[0] ?? '',
    source: formed(value['from'], SOURCE),
    ...(typeof hadData === 'boolean' && { hadData }),
    firsts: listed(value['firsts'], FIRSTS),
    steps: listed(value['steps'], STEPS),
    seconds: amount(value['seconds'], DAY),
    pages: byName(value['pages'], PAGES, pageOf),
    uses: byName(value['uses'], USES, timesOf),
    runs: byName(value['runs'], RUNS, (run) => runOf(run)),
  }
}

/** Somewhere on the site, or near it: `hu-tao`, `teams/…`, `missing/huttao` */
const ADDRESS = /^(?=.{1,96}$)[a-z\d-]+(\/[a-z\d-]+){0,3}$/

export type Guide = Record<
  Exclude<GuideText, 'site' | 'country' | 'browser' | 'os'>,
  string
> &
  Record<GuideNumber, number>

/** What a guide told of a look at it */
export function guideOf(value: unknown): Guide | undefined {
  if (!isRecord(value)) return undefined
  const page = formed(value['page'], ADDRESS)
  const [who] = listed([value['who']], GUESTS)
  if (!page || !who) return undefined
  return {
    ...{ page, who },
    shown: formed(value['shown'], LANGUAGE),
    lang: languageOf(formed(value['lang'], LANGUAGE)),
    source: formed(value['from'], SOURCE),
    device: listed([value['device']], DEVICES)[0] ?? '',
    entry: value['isEntry'] === true ? 'yes' : '',
    ...(Object.fromEntries(
      GUIDE_NUMBERS.map((name) => [name, amount(value[name], DAY)])
    ) as Record<GuideNumber, number>),
  }
}

/**
 * What the MCP server on somebody's computer told of its session, kept as a visit whose runs are the
 * tools and whose browser is the app
 */
export function sessionOf(value: unknown) {
  if (!isRecord(value)) return undefined
  const { tools, app, os, host, ...told } = value
  const visit = visitOf({
    ...{ id: told['id'], n: told['n'] },
    ...{ version: told['version'], build: told['version'] },
    firsts: told['firsts'],
  })
  if (!visit) return undefined
  visit.runs = byName(tools, TOOLS, (tool) => runOf(tool, TOOL_WHYS))
  return {
    visit,
    // (only what it runs in is known: no country, though the address would tell it)
    place: {
      country: '',
      // (none from an older program, which told no `firsts` either)
      device: listed([host], HOSTS)[0] ?? '',
      browser: formed(app, /^[\p{L}\d][\p{L}\d .()+-]{0,39}$/u) || 'Other',
      os: listed([os], SYSTEMS)[0] ?? 'Other',
    },
  }
}

/** The faults of such a session: what kind of error, and where in the program */
export function faultsOf(value: unknown, build: string): Problem[] {
  if (!Array.isArray(value)) return []
  return problemsOf(
    value.flatMap((fault) => {
      if (!isRecord(fault)) return []
      const { tool, error, places, times } = fault
      const [name] = listed([tool], TOOLS)
      const kind = formed(error, /^[A-Z][A-Za-z]{2,39}$/) || 'Error'
      if (!name || !Array.isArray(places)) return []
      const stack = places
        .map((place) => formed(place, /^[\w.-]{1,60}\.m?js:\d{1,7}:\d{1,7}$/))
        .filter(Boolean)
        .slice(0, MAX_PLACES)
        .map((place) => `at ${place}`)
      return [
        {
          ...{ kind: 'logged', message: `${kind} in ${name}` },
          ...{ stack: stack.join('\n'), times },
        },
      ]
    }),
    build
  )
}

/** `12 team-kqm`, `40 run kqm`, `95 kqm failed: memory` */
const isTrail = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{1,7} [a-z][a-z: -]{0,80}$/.test(value) &&
  value
    .split(/[: ]+/)
    .slice(1)
    .every((word) => TRAIL.has(word))

const textOf = (value: unknown, max: number) =>
  typeof value === 'string'
    ? cleanText(value.slice(0, 2 * max), GAME_NAMES).slice(0, max)
    : ''

/** Not one of the site's files: an ad blocker stopped it, as it does Cloudflare's own counter */
const BLOCKED = /^Did not load: (?![\w-]+\.(?:js|css)$)/

function problemOf(value: unknown, build: string): Problem | undefined {
  if (!isRecord(value)) return undefined
  const [kind] = listed([value['kind']], KINDS)
  if (!kind) return undefined
  const message = textOf(value['message'], MAX_MESSAGE) || 'No message'
  if (kind === 'load' && BLOCKED.test(message)) return undefined
  const stack = textOf(value['stack'], MAX_STACK)
  const memory = value['memory']
  return {
    id: hash(`${build}\n${problemKey(message, stack)}`),
    kind,
    message,
    stack,
    components: textOf(value['components'], MAX_STACK),
    times: amount(value['times']) || 1,
    page: listed([value['page']], PAGES)[0] ?? '',
    running: listed(value['running'], RUNS),
    trail: Array.isArray(value['trail'])
      ? value['trail'].filter(isTrail).slice(-MAX_TRAIL)
      : [],
    heap: amount(value['heap']) || undefined,
    limit: amount(value['limit']) || undefined,
    // (0.25 to 8 GB, as browsers tell it)
    memory:
      typeof memory === 'number' && memory > 0
        ? Math.min(memory, 1024)
        : undefined,
    cores: amount(value['cores'], 1024) || undefined,
  }
}

export function problemsOf(value: unknown, build: string): Problem[] {
  if (!Array.isArray(value)) return []
  const found = value
    .slice(0, MAX_PROBLEMS)
    .flatMap((problem) => problemOf(problem, build) ?? [])
  return [...new Map(found.map((problem) => [problem.id, problem])).values()]
}
