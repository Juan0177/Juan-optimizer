// biome-ignore-all lint/complexity/useOptionalChain: it runs in browsers that don't know it
/** What went wrong before the app's scripts ran, as `reportProblem` takes it */
export interface EarlyProblem {
  kind: 'error' | 'rejection' | 'load'
  value: unknown
  /** The place in a file, for an error that came without its own */
  place?: string
}

export interface Early {
  /** Where the counts go; none on a page that is not counted (a local one, a test's) */
  url: string
  /** The app has started: it watches from here on, and gets what was seen so far */
  take: () => EarlyProblem[]
}

declare global {
  var __GO_EARLY__: Early | undefined
  var __GO_BUILD__:
    | { id: string; currentRelease: { version: string } }
    | undefined
}

/**
 * Keeps the errors from before the app's scripts run, and tells of them itself when the app never
 * starts: a browser too old for it, a script that did not load. It is in the page's head as text
 * (apps/frontend/vite.config.mts), so it uses nothing from outside itself, and only what browsers too
 * old for the app know as well.
 */
export function watchStart() {
  const problems: EarlyProblem[] = []
  let isOver = false

  let url = ''
  if (
    /^(www\.)?stellaroptimizer\.com$|^gi-beta\d+\.github\.io$/.test(
      location.hostname
    )
  )
    url = navigator.webdriver ? '' : 'https://stellaroptimizer.com/api/usage'
  else if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname))
    try {
      // (to test a build with a local Worker)
      url = localStorage.getItem('stellar-usage-url') || ''
    } catch {}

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

  const onError = (event: Event) => {
    const { error, message, filename, lineno, colno } = event as ErrorEvent
    const { src, href } = event.target as HTMLScriptElement & HTMLLinkElement
    const file = src || (event.target === window ? '' : href)
    if (message === undefined) {
      // (an ad blocker stops other sites')
      if (file.indexOf(location.origin) !== 0) return
      // An older page, kept by the browser, asks for scripts the site no longer has
      if (src && reloads()) return
      problems.push({ kind: 'load', value: `Did not load: ${file}` })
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
  if (!supports || !supports('importmap'))
    tell('The browser is too old: no import maps')
  const onLoad = () => setTimeout(tell, 5000)
  const onLeave = () => tell()
  const late = setTimeout(() => {
    if (!document.hidden) tell('The app did not start in 60 seconds')
  }, 60000)
  window.addEventListener('error', onError, true)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('load', onLoad)
  window.addEventListener('pagehide', onLeave)

  window.__GO_EARLY__ = {
    url,
    take: () => {
      isOver = true
      clearTimeout(late)
      window.removeEventListener('error', onError, true)
      window.removeEventListener('unhandledrejection', onRejection)
      window.removeEventListener('load', onLoad)
      window.removeEventListener('pagehide', onLeave)
      try {
        sessionStorage.removeItem(RELOADED)
      } catch {}
      return problems.splice(0)
    },
  }
}
