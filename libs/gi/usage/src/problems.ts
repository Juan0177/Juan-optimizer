import type { EarlyProblem } from './early'
import { GAME_NAMES } from './gameNames'
import type { ProblemKind } from './names'
import { cleanText, MAX_MESSAGE, MAX_STACK, stackFrames } from './post'
import { countProblem, isAlso } from './visit'

/** The page is about to go: its files stop loading, and what needs them fails */
let isGoing = false

/** Errors counted already, with their keys: one leaves several traces (logged, then a crash) */
const counted = new WeakMap<Error, string>()

/**
 * Nothing to fix: cancelled on purpose, a layout the browser finishes later, a browser without
 * IndexedDB (an iPhone in Lockdown Mode) or that denies it (Safari with cookies blocked too): the
 * data go elsewhere then. An extension's message to itself, which Safari tells the page of
 */
const HARMLESS =
  /^AbortError|ResizeObserver loop|^Error: IndexedDB is not available|^UnknownError: The user denied permission|^SecurityError: IDBFactory\.open\(\) called in an invalid security context|^Error: Invalid call to runtime\.sendMessage\(\)/
const NOT_LOADED =
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/
/**
 * An uncaught error of the site names one of its files. One that names none was thrown by a script
 * put into the page (an iPhone browser's own, an extension's) or another site's, unless the browser
 * had no memory left to say where (Firefox)
 */
const NO_MEMORY = /out of memory/i
const MAX_FRAMES = 40
/** A page that said it goes, and is still there after this long, stays (it only started a download) */
const STAYS = 10_000

/** An error, also one made in another window or an extension's own world */
const isError = (value: unknown): value is Error =>
  value instanceof Error ||
  value instanceof DOMException ||
  ['[object Error]', '[object DOMException]'].includes(
    Object.prototype.toString.call(value)
  )

/** Counts an error the app caught, and sends it: its words, where it came from and the page */
export function reportProblem(
  kind: ProblemKind,
  error: unknown,
  components?: string
) {
  report(kind, [error], { components })
}

function report(
  kind: ProblemKind,
  values: unknown[],
  { place, components }: { place?: string; components?: string } = {}
) {
  if (isGoing) return
  const error = values.find(isError)
  const known = error && counted.get(error)
  if (known) return isAlso(known, kind, components && placesOf(components))
  const message = cleanText(values.map(words).join(' '), GAME_NAMES).slice(
    0,
    MAX_MESSAGE
  )
  const stack = error?.stack || values.map(placeOf).find(Boolean) || place
  // (an extension's error can crash the app all the same)
  if (HARMLESS.test(message) || (kind !== 'crash' && isForeign(stack))) return
  const places = placesOf(stack) || placesOf(place)
  if (kind === 'error' && !places && !NO_MEMORY.test(message)) return
  const isTrace = kind !== 'crash' && kind !== 'storage' && kind !== 'start'
  const key = countProblem({
    kind: isTrace && NOT_LOADED.test(message) ? 'load' : kind,
    message,
    stack: places,
    components: placesOf(components),
  })
  if (key && error) counted.set(error, key)
}

/** A value as an error's text; of an object only its kind, since what is in it may be the visitor's */
function words(value: unknown): string {
  if (typeof value === 'string') return value
  if (isError(value)) {
    const { name, message, cause } = value as Error & { cause?: unknown }
    const why = isError(cause) ? ` (${cause.name}: ${cause.message})` : ''
    return `${name}: ${message}${why}`
  }
  if (value instanceof ErrorEvent && value.message) return value.message
  if (value instanceof Event) {
    // (a database request's)
    const { error } = (value.target ?? {}) as { error?: unknown }
    return `${value.type} event${isError(error) ? ` (${words(error)})` : ''}`
  }
  return Object(value) === value
    ? Object.prototype.toString.call(value)
    : String(value)
}

/** Where an error event says it came from (a worker's: it has no more than that) */
const placeOf = (value: unknown) =>
  value instanceof ErrorEvent && value.filename
    ? `${value.filename}:${value.lineno}:${value.colno}`
    : undefined

/** A stack's lines that name a place in a file, without the visitor's address */
const placesOf = (stack?: string) =>
  stackFrames(stack)
    .slice(0, MAX_FRAMES)
    .map((line) => cleanText(line.trim(), GAME_NAMES))
    .join('\n')
    .slice(0, MAX_STACK) || undefined

/**
 * Thrown by an extension (also one that took the place of the page's `fetch`: the site's own lines
 * follow then), or all of it in scripts the browser put in
 */
const isForeign = (stack = '') => {
  const thrownIn = /[\w-]+:\/\//.exec(stack)?.[0]
  return (
    !!thrownIn &&
    (thrownIn.endsWith('-extension://') || !stack.includes(location.origin))
  )
}

/**
 * Counts every error from here on, and the ones since the page began (`early`): uncaught ones,
 * files that did not load, and what the app caught and logged. Returns what ends it.
 */
export function watchProblems(early: EarlyProblem[] = []) {
  let stays: ReturnType<typeof setTimeout> | undefined
  const goes = () => {
    isGoing = true
    clearTimeout(stays)
    stays = setTimeout(() => (isGoing = false), STAYS)
  }

  const safely =
    <T extends unknown[]>(watch: (...args: T) => void) =>
    (...args: T) => {
      try {
        watch(...args)
      } catch {
        // (an error that can't be read: the app goes on without it)
      }
    }

  const onError = safely((event: Event) => {
    if (event instanceof ErrorEvent) {
      const { error, message } = event
      return report('error', [isError(error) ? error : message], {
        place: placeOf(event),
      })
    }
    const { target } = event
    const file =
      target instanceof HTMLScriptElement
        ? target.src
        : // (not a script loaded ahead: the import that needs it asks again, and tells when that fails)
          target instanceof HTMLLinkElement && target.rel !== 'modulepreload'
          ? target.href
          : ''
    if (file.startsWith(location.origin))
      report('load', [`Did not load: ${file}`])
  })
  const onRejection = safely((event: PromiseRejectionEvent) =>
    report('rejection', [event.reason])
  )
  const onPreload = safely((event: Event) => {
    report('load', [(event as Event & { payload?: unknown }).payload])
    // (the app takes it on itself: it loads the page again)
    queueMicrotask(() => event.defaultPrevented && goes())
  })
  window.addEventListener('error', onError, true)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('vite:preloadError', onPreload)
  window.addEventListener('beforeunload', goes)

  const { error, warn } = console
  const logged = safely((values: unknown[], stack?: string) =>
    // (its first line is the function below)
    report('logged', values, { place: stackFrames(stack).slice(1).join('\n') })
  )
  const warned = safely((values: unknown[]) => {
    if (values.some(isError)) report('warned', values)
  })
  console.error = (...values: unknown[]) => {
    error.apply(console, values)
    logged(values, new Error().stack)
  }
  console.warn = (...values: unknown[]) => {
    warn.apply(console, values)
    warned(values)
  }

  for (const { kind, value, place } of early)
    safely(() => report(kind, [value], { place }))()

  return () => {
    window.removeEventListener('error', onError, true)
    window.removeEventListener('unhandledrejection', onRejection)
    window.removeEventListener('vite:preloadError', onPreload)
    window.removeEventListener('beforeunload', goes)
    clearTimeout(stays)
    isGoing = false
    Object.assign(console, { error, warn })
  }
}
