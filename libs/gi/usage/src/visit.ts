import {
  device,
  hardware,
  heapNow,
  isReload,
  randomId,
  readStored,
  send,
  store,
  takeSource,
} from './browser'
import type {
  PageName,
  ProblemKind,
  RunName,
  RunWhy,
  StepName,
  UseName,
} from './names'
import type { ProblemPost, UsagePost, VisitPost } from './post'
import {
  languageOf,
  MAX_PROBLEMS,
  MAX_SECONDS_LISTED,
  problemKey,
} from './post'
import { forgetSeen, isBack, noteStep, noteVisit } from './seen'

/** On a browser that is not counted: by the switch in Settings, or an address with `?notrack` */
const OFF_KEY = 'stellar-notrack'
/** This tab's visit, for the page after a reload */
const VISIT_KEY = 'stellar-visit'

const SECOND = 1000
const MINUTE = 60 * SECOND
/** A visit ends after this long without a click, key or scroll */
const VISIT_ENDS = 30 * MINUTE
/** A page nobody touches counts as in use for this long */
const IN_USE = 2 * MINUTE
/** How often a page on screen says it is alive (in the tab's storage) */
const BEAT = 5 * SECOND
/** When a page on screen tells its counts: early once, in case it never gets to say more */
const TELL_FIRST = 10 * SECOND
const TELL_EVERY = 5 * MINUTE
/** More time in use than this is worth telling on its own */
const WORTH_TELLING = 20
/** Lets an error's other traces come in first */
const PROBLEM_DELAY = 1.5 * SECOND
/** A tab found dead later than this was closed with the computer, not crashed */
const DIED_WITHIN = 10 * MINUTE
/** A page that asked for a reload is gone by then, or stays: the reload was called off */
const RELOADS_WITHIN = 30 * SECOND
/** Errors in one post: a request from a page that is going may hold 64 KB */
const MAX_TOLD = 5
const MAX_POSTS = 500
const TRAIL = 12

export interface UsageOptions {
  /** Where the counts go */
  url: string
  version: string
  build: string
  /** The language the site shows now */
  shown: () => string
  /** The page of the address: also one that fails before it shows */
  page: () => PageName
  isTranslated: () => boolean
  /** The tab died during these runs, before this page */
  onDied?: (running: RunName[]) => void
}

interface Open {
  visit: VisitPost
  began: number
  /** The page was on screen: one opened behind another, or ahead of time, is no visit yet */
  wasShown: boolean
  /** How often each of its errors came, by `problemKey` */
  problems: Record<string, number>
}

interface Kept extends Open {
  at: number
  /** It was on screen: a page that finds it so after a reload follows one that died */
  isShown: boolean
  /** How long ago the page was opened, in ms */
  age: number
  page?: PageName
  running: RunName[]
  trail: string[]
  heap?: number
}

let options: UsageOptions | undefined
let hasData: (() => boolean) | undefined
let open: Open | undefined
let page: PageName | undefined
let running: RunName[] = []
let trail: string[] = []
const problems = new Map<string, ProblemPost>()
const untold = new Set<string>()

let openedAt = 0
let isShown = false
/** When the page asked for a reload */
let reloadAt = 0
let isChanged = false
let lastInput = 0
let lastSpent = 0
let lastTold = 0
let toldSeconds = 0
let beat: ReturnType<typeof setInterval> | undefined
let soon: ReturnType<typeof setTimeout> | undefined
let unlisten: (() => void) | undefined

/** Whether this browser is counted (Settings) */
export function isCounted() {
  return readStored('localStorage', OFF_KEY) === undefined
}
/** Counts this browser, or stops and forgets what it kept for the counts */
export function setCounted(on: boolean) {
  store('localStorage', OFF_KEY, on ? undefined : 1)
  if (!options || on === !!open) return
  if (on) return begin()
  open = undefined
  clear()
  forgetSeen()
  store('sessionStorage', VISIT_KEY, undefined)
}

export function startVisits(next: UsageOptions) {
  options = next
  openedAt = Date.now()
  listen()
  if (isCounted()) resume()
}

export function stopVisits() {
  unlisten?.()
  clearInterval(beat)
  options = hasData = open = page = beat = unlisten = undefined
  running = []
  isShown = false
  reloadAt = 0
  clear()
}

/** The app's data are there: only now is it known whether this is a newcomer */
export function countStart(hasDataNow: () => boolean) {
  hasData = hasDataNow
  arrive()
}

/** A page of the app was opened; another one of the same kind is not another page */
export function countPage(name: PageName) {
  if (name === page) return
  spend()
  page = name
  openPage()
}

/** What a newcomer does with each of these for the first time */
const STEP_OF: Partial<Record<UseName, StepName>> = {
  'import-enka': 'data',
  'import-file': 'data',
  'import-scan': 'data',
  'add-artifact': 'data',
  'add-weapon': 'data',
  'add-character': 'data',
  'team-new': 'team',
  'team-link-add': 'team',
  'team-share-add': 'team',
  'team-import': 'team',
}

/** A part of the site was used */
export function countUse(name: UseName) {
  if (!open) return
  const { uses } = open.visit
  uses[name] = (uses[name] ?? 0) + 1
  changed(name)
  const step = STEP_OF[name]
  if (step) reach(step)
}

export type EndRun = (how: 'done' | 'stopped' | 'failed', why?: RunWhy) => void

/** A run was started; call what it returns when it ends (only the first call counts) */
export function countRun(name: RunName): EndRun {
  const from = performance.now()
  const runNow = () => open && (open.visit.runs[name] ??= { started: 0 })
  const started = runNow()
  if (started) started.started++
  running = [...running, name]
  changed(`run ${name}`)
  reach('run')
  // (told while it runs: a tab that dies of it, and is then closed, would take it along)
  if (Date.now() - lastTold > MINUTE) tellSoon()
  let hasEnded = false
  return (how, why = 'other') => {
    if (hasEnded) return
    hasEnded = true
    const at = running.indexOf(name)
    running = running.filter((_, i) => i !== at)
    // (the visit it started in may be over: it ends in the one there is now)
    const run = runNow()
    if (!run) return
    if (how === 'failed')
      run.failed = { ...run.failed, [why]: (run.failed?.[why] ?? 0) + 1 }
    else run[how] = (run[how] ?? 0) + 1
    if (how === 'done' && (run.seconds?.length ?? 0) < MAX_SECONDS_LISTED)
      run.seconds = [
        ...(run.seconds ?? []),
        Math.round((performance.now() - from) / 100) / 10,
      ]
    changed(how === 'failed' ? `${name} failed: ${why}` : `${name} ${how}`)
  }
}

export interface Problem {
  kind: ProblemKind
  message: string
  stack?: string
  components?: string
}

/** An error, sent soon the first time it comes: returns its key, for `isAlso` */
export function countProblem(
  { kind, message, stack, components }: Problem,
  where: Pick<Kept, 'page' | 'running' | 'heap'> = {
    page: options?.page(),
    running,
    heap: heapNow(),
  }
): string | undefined {
  if (!open) return undefined
  const key = problemKey(message, stack)
  const times = (open.problems[key] ?? 0) + 1
  if (times === 1 && Object.keys(open.problems).length >= MAX_PROBLEMS)
    return undefined
  open.problems[key] = times
  problems.set(key, {
    ...(problems.get(key) ?? {
      kind,
      message,
      ...(stack && { stack }),
      ...(components && { components }),
      ...(where.page && { page: where.page }),
      ...(where.running.length && { running: where.running }),
      ...(where.heap && { heap: where.heap }),
      ...(trail.length && { trail }),
      ...hardware(),
    }),
    times,
  })
  untold.add(key)
  isChanged = true
  if (times === 1) tellSoon()
  return key
}

/** The worst first, as in names.json */
export const KINDS: ProblemKind[] = [
  'crash',
  'died',
  'start',
  'storage',
  'load',
  'error',
  'rejection',
  'logged',
  'warned',
]

/** An error already counted left another trace: it counts as the worst of them */
export function isAlso(key: string, kind: ProblemKind, components?: string) {
  const known = problems.get(key)
  if (!known || KINDS.indexOf(kind) >= KINDS.indexOf(known.kind)) return
  problems.set(key, { ...known, kind, ...(components && { components }) })
  untold.add(key)
  isChanged = true
  tellSoon()
}

function resume() {
  const kept = readStored<Kept>('sessionStorage', VISIT_KEY)
  // (taken also where a visit goes on, or a later one would tell it as its own)
  const from = takeSource()
  const now = Date.now()
  // (on screen, but this page is no reload: the copy a duplicated tab gets of another's visit)
  if (!kept || (kept.isShown && !isReload()) || now - kept.at > VISIT_ENDS)
    return begin(from)
  open = {
    visit: kept.visit,
    began: kept.began,
    wasShown: kept.wasShown,
    problems: kept.problems,
  }
  page = kept.page
  trail = kept.trail
  toldSeconds = kept.visit.seconds
  lastTold = now
  show()
  if (hasDied(kept)) {
    tellDeath(kept)
    // (at once: the page that died may have been an older version than this one)
    tell()
  }
  const { version, build } = options!
  Object.assign(open.visit, { version, build })
}

function hasDied({ isShown, page, at, running, age }: Kept) {
  if (!isShown || !page || Date.now() - at > DIED_WITHIN) return false
  // (a page's first seconds: some browsers reload it then without a word)
  return running.length > 0 || age >= BEAT
}

function tellDeath(kept: Kept) {
  if (kept.running.length) options!.onDied?.(kept.running)
  // (its last sign of life: right after a run began, or minutes into it)
  note('stopped', kept.at - kept.began)
  countProblem(
    {
      kind: 'died',
      message: kept.running.length
        ? `The tab died during ${kept.running.join(' and ')}`
        : `The tab died with nothing running, on ${kept.page}`,
    },
    kept
  )
}

function begin(from?: string) {
  const { version, build, shown } = options!
  clear()
  open = {
    visit: {
      id: randomId(),
      n: 0,
      version,
      build,
      lang: languageOf(navigator.language || ''),
      shown: shown(),
      device: device(),
      ...(from && { from }),
      seconds: 0,
      pages: {},
      uses: {},
      runs: {},
    },
    began: Date.now(),
    wasShown: false,
    problems: {},
  }
  isChanged = true
  lastTold = Date.now()
  show()
  openPage()
}

function clear() {
  problems.clear()
  untold.clear()
  trail = []
  toldSeconds = 0
  isChanged = false
  clearTimeout(soon)
  soon = undefined
}

/** Once the page was on screen and its data are there: what this visit is for this browser */
function arrive() {
  if (!open?.wasShown || !hasData || open.visit.firsts) return
  const { visit } = open
  visit.hadData = hasData()
  visit.firsts = noteVisit(visit.hadData)
  isChanged = true
  if (isBack()) reach('return')
}

function reach(step: StepName) {
  if (!open || !noteStep(step)) return
  open.visit.steps = [...(open.visit.steps ?? []), step]
}

function openPage() {
  if (!open || !page) return
  const { pages } = open.visit
  const [times, seconds] = pages[page] ?? [0, 0]
  pages[page] = [times + 1, seconds]
  changed(page)
}

function changed(what: string) {
  if (!open) return
  isChanged = true
  note(what, Date.now() - open.began)
}

/** A step of the visit, `after` so many ms of it */
function note(what: string, after: number) {
  trail = [...trail, `${Math.round(after / SECOND)} ${what}`].slice(-TRAIL)
}

/** Adds the time since the last call to the visit and its page, when it was in use */
function spend() {
  const now = Date.now()
  const seconds = Math.min(now - lastSpent, MINUTE) / SECOND
  lastSpent = now
  if (!open || !isShown || now - lastInput > IN_USE || seconds <= 0) return
  open.visit.seconds += seconds
  const here = page && open.visit.pages[page]
  if (here) here[1] += seconds
}

const isWorthTelling = () =>
  !!open && (isChanged || open.visit.seconds - toldSeconds >= WORTH_TELLING)

function tellSoon() {
  soon ??= setTimeout(tell, PROBLEM_DELAY)
}

function tell() {
  clearTimeout(soon)
  soon = undefined
  if (!options || !open?.wasShown || open.visit.n >= MAX_POSTS) return
  spend()
  const { visit } = open
  visit.n++
  visit.shown = options.shown()
  if (options.isTranslated()) visit.isTranslated = true
  const told = [...untold].slice(0, MAX_TOLD)
  for (const key of told) untold.delete(key)
  const post: UsagePost = {
    visit: {
      ...visit,
      seconds: Math.round(visit.seconds),
      pages: Object.fromEntries(
        Object.entries(visit.pages).map(([name, [times, seconds]]) => [
          name,
          [times, Math.round(seconds)],
        ])
      ),
    },
    ...(told.length && { problems: told.map((key) => problems.get(key)!) }),
  }
  isChanged = untold.size > 0
  if (isChanged) tellSoon()
  toldSeconds = visit.seconds
  lastTold = Date.now()
  keep()
  void send(options.url, JSON.stringify(post)).then((isSent) => {
    if (isSent || open?.visit !== visit) return
    for (const key of told) untold.add(key)
    isChanged = true
  })
}

/** Keeps the visit in the tab, for the page after a reload (or a crash) */
function keep() {
  if (!open) return
  store('sessionStorage', VISIT_KEY, {
    ...open,
    at: Date.now(),
    isShown: isShown && Date.now() - reloadAt > RELOADS_WITHIN,
    age: Date.now() - openedAt,
    page,
    running,
    trail,
    heap: heapNow(),
  } satisfies Kept)
}

function show() {
  isShown = document.visibilityState !== 'hidden'
  lastInput = lastSpent = Date.now()
  clearInterval(beat)
  if (!open || !isShown) return
  if (!open.wasShown) {
    open.wasShown = true
    arrive()
    if (untold.size) tellSoon()
  }
  keep()
  beat = setInterval(() => {
    spend()
    const wait = open?.visit.n ? TELL_EVERY : TELL_FIRST
    if (Date.now() - lastTold >= wait && isWorthTelling()) tell()
    else keep()
  }, BEAT)
}

function leave() {
  spend()
  isShown = false
  clearInterval(beat)
  if (isWorthTelling()) tell()
  else keep()
}

/** Someone is here: a new visit when the last sign of it was long ago */
function touch() {
  if (open && Date.now() - lastInput > VISIT_ENDS) {
    if (isWorthTelling()) tell()
    return begin()
  }
  lastInput = Date.now()
}

/** A reload the page asks for is no death: some browsers open the new page before this one leaves */
function reloads({ navigationType }: Event & { navigationType?: string }) {
  if (navigationType !== 'reload') return
  reloadAt = Date.now()
  keep()
}

function listen() {
  unlisten?.()
  const { navigation } = window as { navigation?: EventTarget }
  const seen = () => {
    if (document.visibilityState === 'hidden') return leave()
    touch()
    show()
  }
  const inputs = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
  const passive = { passive: true, capture: true }
  document.addEventListener('visibilitychange', seen)
  window.addEventListener('pageshow', seen)
  window.addEventListener('pagehide', leave)
  navigation?.addEventListener('navigate', reloads)
  for (const input of inputs) window.addEventListener(input, touch, passive)
  unlisten = () => {
    document.removeEventListener('visibilitychange', seen)
    window.removeEventListener('pageshow', seen)
    window.removeEventListener('pagehide', leave)
    navigation?.removeEventListener('navigate', reloads)
    for (const input of inputs)
      window.removeEventListener(input, touch, passive)
  }
}
