// biome-ignore-all lint/complexity/useOptionalChain: it runs in browsers that don't know it
/** What went wrong before the app's scripts ran, as `reportProblem` takes it */
export interface EarlyProblem {
  kind: 'error' | 'rejection' | 'load'
  value: unknown
  /** The place in a file, for an error that came without its own */
  place?: string
  /** A script loaded ahead: it arrived after all when the app starts */
  isAhead?: boolean
}

export interface Early {
  /** `usageUrl` */
  url: string
  /** The app has started: it watches from here on, and gets what was seen so far */
  take: () => EarlyProblem[]
}

/** What the loading screen says of an app that doesn't come, in one language */
export interface StartWords {
  failed: string
  slow: string
  again: string
}

declare global {
  var __GO_EARLY__: Early | undefined
  var __GO_BUILD__:
    | { id: string; currentRelease: { version: string } }
    | undefined
  /** The browser keeps nothing for the site: its storage lasts until the page closes */
  var __GO_STORAGE_BLOCKED__: boolean | undefined
}

/**
 * Where the browser blocks the site's data, reading `localStorage` throws. The page then gets one
 * that lasts until it closes, before any script reads it: in the page's head as text, as
 * `watchStart`.
 */
export function replaceBlockedStorage() {
  // (its entries are its own properties, as in a browser's)
  class PageStorage {
    [key: string]: unknown
    get length(): number {
      return Object.keys(this).length
    }
    key(index: number) {
      const key = Object.keys(this)[index]
      return key === undefined ? null : key
    }
    getItem(key: string) {
      const own = Object.getOwnPropertyDescriptor(this, key)
      return own ? own.value : null
    }
    setItem(key: string, value: unknown) {
      Object.defineProperty(this, key, {
        value: String(value),
        configurable: true,
        enumerable: true,
        writable: true,
      })
    }
    removeItem(key: string) {
      delete this[key]
    }
    clear() {
      for (const key of Object.keys(this)) delete this[key]
    }
  }
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      if (window[name]) continue
    } catch {}
    try {
      Object.defineProperty(window, name, {
        value: new PageStorage(),
        configurable: true,
      })
      window.__GO_STORAGE_BLOCKED__ = true
    } catch {}
  }
}

/** Where the counts go; none from a page that is not counted (a local one, a test's) */
export function usageUrl() {
  const { hostname } = location
  if (/^(www\.)?stellaroptimizer\.com$|^gi-beta\d+\.github\.io$/.test(hostname))
    return navigator.webdriver ? '' : 'https://stellaroptimizer.com/api/usage'
  try {
    // (to test a build with a local Worker)
    if (/^(localhost|127\.0\.0\.1)$/.test(hostname))
      return localStorage.getItem('stellar-usage-url') || ''
  } catch {}
  return ''
}

/**
 * Keeps the errors from before the app's scripts run, and tells of them itself when the app never
 * starts: a browser too old for it, a script that did not load. The visitor is told as well, instead
 * of a loading screen that never ends. It is in the page's head as text
 * (apps/frontend/vite.config.mts), so it uses nothing from outside itself, and only what browsers too
 * old for the app know as well.
 */
export function watchStart(
  /** By the site's code for a language */
  words: { [language: string]: StartWords; en: StartWords },
  siteLanguage: (tag: string) => string,
  urlOf: typeof usageUrl
) {
  const problems: EarlyProblem[] = []
  let isOver = false
  const url = urlOf()

  const RELOADED = 'go-start-reload'
  /** Loads the page anew, once: not again while the app hasn't started since */
  const reloads = () => {
    try {
      if (sessionStorage.getItem(RELOADED)) return false
      sessionStorage.setItem(RELOADED, '1')
    } catch {
      return false
    }
    isOver = true
    location.reload()
    return true
  }

  /** Under the name on the loading screen (apps/frontend/index.html), with a way to try again */
  const say = (what: 'failed' | 'slow') => {
    const line = document.querySelector('.boot-tag')
    if (!line) {
      if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', () => say(what))
      return
    }
    let language = navigator.language || 'en'
    try {
      language = localStorage.getItem('i18nextLng') || language
    } catch {}
    const own = words[siteLanguage(language).split('-')[0]] || words.en
    const again = document.createElement('button')
    again.textContent = own.again
    again.onclick = () => location.reload()
    line.setAttribute('role', 'alert')
    line.textContent = own[what]
    line.appendChild(again)
  }

  const onError = (event: Event) => {
    const { error, message, filename, lineno, colno } = event as ErrorEvent
    const { tagName, src, href, rel } = event.target as HTMLScriptElement &
      HTMLLinkElement
    const isScript = tagName === 'SCRIPT'
    const file = isScript ? src : tagName === 'LINK' ? href : ''
    if (message === undefined) {
      // (an ad blocker stops other sites')
      if (file.indexOf(location.origin) !== 0) return
      // An older page, kept by the browser, asks for scripts the site no longer has
      if (isScript && reloads()) return
      problems.push({
        kind: 'load',
        value: `Did not load: ${file}`,
        isAhead: rel === 'modulepreload',
      })
      if (isScript) {
        clearInterval(slow)
        say('failed')
      }
    } else
      problems.push({
        kind: 'error',
        value: error || message,
        place: `${filename}:${lineno}:${colno}`,
      })
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    problems.push({ kind: 'rejection', value: event.reason })
  }

  const tell = (why?: string) => {
    const first = problems[0]
    if (isOver || !url || !(why || first)) return
    isOver = true
    try {
      if (localStorage.getItem('stellar-notrack')) return
    } catch {}
    const error = (first ? first.value : undefined) as Error | undefined
    const build = window.__GO_BUILD__
    const text = String(why || (error && error.message) || error)
    navigator.sendBeacon(
      url,
      JSON.stringify({
        visit: {
          id: `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`,
          n: 1,
          version: build ? build.currentRelease.version : '',
          build: build ? build.id : '',
          lang: (navigator.language || '').toLowerCase(),
          shown: 'en',
          device: '',
          seconds: Math.round(performance.now() / 1000),
          pages: {},
          uses: {},
          runs: {},
        },
        problems: [
          {
            kind: 'start',
            message: text.replace(/https?:\/\/[^\s]*\//g, '').slice(0, 300),
            stack: String(
              (error && error.stack) || (first && first.place) || ''
            )
              .replace(/https?:\/\/[^\s]*\//g, '')
              .slice(0, 2000),
            times: 1,
          },
        ],
      })
    )
  }

  const { supports } = HTMLScriptElement as { supports?(type: string): boolean }
  // (the page itself says so then)
  const isTooOld = !supports || !supports('importmap')
  if (isTooOld) tell('The browser is too old: no import maps')
  /** Time asleep is none of it: else it would be over before a page that wakes can go on */
  const afterAwake = (seconds: number, act: () => void) => {
    let left = seconds
    const beat = setInterval(() => {
      if (--left) return
      clearInterval(beat)
      act()
    }, 1000)
    return beat
  }
  const slow = afterAwake(20, () => {
    if (!isTooOld) say('slow')
  })
  const onLoad = () => setTimeout(tell, 5000)
  const onLeave = () => tell()
  const late = afterAwake(60, () => {
    if (!document.hidden) tell('The app did not start in 60 seconds')
  })
  window.addEventListener('error', onError, true)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('load', onLoad)
  window.addEventListener('pagehide', onLeave)

  window.__GO_EARLY__ = {
    url,
    take: () => {
      isOver = true
      clearInterval(late)
      clearInterval(slow)
      window.removeEventListener('error', onError, true)
      window.removeEventListener('unhandledrejection', onRejection)
      window.removeEventListener('load', onLoad)
      window.removeEventListener('pagehide', onLeave)
      try {
        sessionStorage.removeItem(RELOADED)
      } catch {}
      return problems.splice(0).filter((problem) => !problem.isAhead)
    },
  }
}
