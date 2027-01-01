import type {
  Device,
  FirstOf,
  GuestName,
  HostName,
  PageName,
  ProblemKind,
  RunName,
  RunWhy,
  StepName,
  ToolName,
  ToolWhy,
  UseName,
} from './names'

/**
 * What a page tells the Worker (tools/usage-worker): its visit so far, each time in full, so that
 * one lost on the way costs nothing, and the errors that are new or came again since the last time.
 */
export interface UsagePost {
  visit: VisitPost
  problems?: ProblemPost[]
}

/** How a kind of run went in a visit */
export interface RunCount {
  started: number
  done?: number
  stopped?: number
  failed?: Partial<Record<RunWhy, number>>
  /** How long the finished ones took, in seconds (the first few) */
  seconds?: number[]
}

export interface VisitPost {
  /** Made up for this visit and gone with it: tells its later posts from another visit's */
  id: string
  /** Which of its posts this is */
  n: number
  version: string
  build: string
  /** The browser's language, and the one the site shows */
  lang: string
  shown: string
  /** The browser translates the page */
  isTranslated?: true
  device: Device
  /** The site whose link was followed here */
  from?: string
  /** The browser had data of the app when the visit began (none: a newcomer) */
  hadData?: boolean
  firsts?: FirstOf[]
  steps?: StepName[]
  /** Seconds in use: on screen, and touched in the last two minutes */
  seconds: number
  /** Times opened, and the seconds in use there */
  pages: Partial<Record<PageName, [times: number, seconds: number]>>
  uses: Partial<Record<UseName, number>>
  runs: Partial<Record<RunName, RunCount>>
}

export interface ProblemPost {
  kind: ProblemKind
  message: string
  stack?: string
  /** React's components it happened in */
  components?: string
  /** How often in this visit so far */
  times: number
  page?: PageName
  /** The runs that were going on */
  running?: RunName[]
  /** The last pages opened, parts used and runs, each with the seconds since the visit began */
  trail?: string[]
  /**
   * JavaScript memory in use and the most the browser gives a page (MB; about 1,000 in a 32-bit
   * browser, 2,000 and more in others), the device's memory (GB) and threads: where the browser tells
   */
  heap?: number
  limit?: number
  memory?: number
  cores?: number
}

/**
 * What a guide, any of the site's static pages (apps/frontend/seo), tells of a look at it: each post
 * only what is new since the one before. Nothing in them ties a visit's pages together.
 */
export interface GuidePost {
  guide: {
    /** Its address in English: `hu-tao`, `teams/…` */
    page: string
    /** The browser's language, and the page's */
    lang: string
    shown: string
    device: Device
    who: GuestName
    /** Where the visit came from: another site, or the `app` */
    from?: string
    /** The visit began with this page */
    isEntry: boolean
  } & Partial<Record<GuideNumber, number>>
}
/**
 * How the Worker keeps it, and the owner's viewer reads it: the texts of a row in this order, then its
 * numbers. Of those, `visitors` are browsers, each once a day, `stayed` the looks of over ten seconds
 * and those that went on to another page here, `toApp` those that went on to the app, and `calculated`
 * the answers of a calculator.
 */
export const GUIDE_TEXTS = [
  ...(['site', 'page', 'shown', 'lang', 'source', 'country'] as const),
  ...(['device', 'browser', 'os', 'who', 'entry'] as const),
] as const
export const GUIDE_NUMBERS = [
  ...(['views', 'visitors', 'stayed', 'seconds'] as const),
  ...(['toApp', 'calculated'] as const),
] as const
export type GuideText = (typeof GUIDE_TEXTS)[number]
export type GuideNumber = (typeof GUIDE_NUMBERS)[number]

/**
 * What the MCP server on a player's computer (apps/mcp) tells of a session: which tools were used,
 * never with what. Tools used within half an hour of each other are one session.
 */
export interface SessionPost {
  session: {
    /** As a visit's */
    id: string
    n: number
    version: string
    /** The app that uses it ("Claude Code"), as it calls itself */
    app?: string
    os?: string
    host?: HostName
    /** What this is the computer's first session of, from a day it notes for itself */
    firsts?: FirstOf[]
    tools: Partial<Record<ToolName, ToolCount>>
  }
  faults?: FaultPost[]
}

export type ToolCount = Omit<RunCount, 'failed'> & {
  failed?: Partial<Record<ToolWhy, number>>
}

/** A fault of the program: its words are left out, as they may be about the player's files */
export interface FaultPost {
  tool: ToolName
  /** "TypeError" */
  error: string
  /** Where in the program: "main.mjs:1:200" */
  places: string[]
  times: number
}

export const MAX_PLACES = 8
export const MAX_MESSAGE = 300
export const MAX_STACK = 4000
/** Different errors one visit may send */
export const MAX_PROBLEMS = 10
export const MAX_SECONDS_LISTED = 20

/**
 * An error's text without what is the visitor's: of an address only its file's name (no team id,
 * query or player's number), of a bad JSON's text, which browsers quote, nothing, and `names` (whom
 * the visitor plays, and with what: GAME_NAMES) as what is said instead
 */
export const cleanText = (text: string, names: ReadonlyMap<string, string>) =>
  text
    .replace(/\b(?:data|blob):[^\s)'"]+/g, '(data)')
    .replace(
      /\b(?:https?|file):\/\/[^\s/)'"]*([^\s)'"]*?)((?::\d+){0,2})(?=[\s)'"]|$)/g,
      (_, path: string, place: string) =>
        (path.replace(/[?#].*/, '').match(/[^/]+\.\w{2,5}$/)?.[0] ?? 'page') +
        place
    )
    .replace(/\d{8,}/g, '#')
    .replace(
      /(["'`])[\s\S]*\1(\.\.\.)? is not valid JSON/,
      '"…" is not valid JSON'
    )
    .replace(/(JSON Parse error: [^"'`]*)["'`][\s\S]*/, '$1"…"')
    .replace(/[A-Za-z]+/g, (word) => names.get(word) ?? word)

/** A browser's language without its country; Chinese by its script, which the site has two of */
export function languageOf(tag: string) {
  const [main = '', ...rest] = tag.toLowerCase().split('-')
  if (main !== 'zh') return main
  return /hant|tw|hk|mo/.test(rest.join('-')) ? 'zh-hant' : 'zh-hans'
}

/** The lines of a stack that name a place in a file: `at f (app.js:1:2)`, or Firefox's `f@app.js:1:2` */
export const stackFrames = (stack = '') =>
  stack.split('\n').filter((line) => /[\w-]+\.[cm]?[jt]sx?.*:\d+/.test(line))

/** A short number for a text (cyrb53) */
export function hash(text: string) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909)
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

/** An error's words, the same whatever numbers and ids are in them */
export const plainMessage = (message: string) =>
  message.replace(/\b[0-9a-f-]*\d[0-9a-f-]{6,}\b|\d+/gi, '#')

/** The same error again: its words and where it came from */
export const problemKey = (message: string, stack?: string) =>
  hash(
    [
      plainMessage(message),
      ...stackFrames(stack)
        .slice(0, 3)
        .map((line) => line.trim()),
    ].join('\n')
  )
