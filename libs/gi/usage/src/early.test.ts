import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceBlockedStorage, usageUrl, watchStart } from './early'
import type { UsagePost } from './post'

let posts: UsagePost[]
let hasImportMaps: boolean
let reload: ReturnType<typeof vi.fn>
const words = {
  en: { failed: 'Did not load.', slow: 'Takes long.', again: 'Reload' },
  chs: { failed: '加载失败。', slow: '时间长。', again: '重新加载' },
}
const siteLanguage = (tag: string) => (tag === 'zh-CN' ? 'chs' : tag)
/** As the page runs it: its text alone, which so has all it needs */
const run = () =>
  new Function(
    'location',
    `(${watchStart})(${JSON.stringify(words)}, ${siteLanguage}, ${usageUrl})`
  )({
    origin: location.origin,
    hostname: location.hostname,
    reload,
  })
const app = `${location.origin}/assets/index-Ab12.js`

beforeEach(() => {
  vi.useFakeTimers()
  posts = []
  hasImportMaps = true
  reload = vi.fn()
  // (most look at the page after its one reload)
  sessionStorage.setItem('go-start-reload', '1')
  localStorage.setItem('stellar-usage-url', 'http://counts.test')
  Object.assign(HTMLScriptElement, { supports: () => hasImportMaps })
  Object.assign(navigator, {
    sendBeacon: (_url: string, body: string) => posts.push(JSON.parse(body)),
  })
  window.__GO_BUILD__ = { id: 'b1', currentRelease: { version: '1.0.0' } }
})
afterEach(() => {
  window.__GO_EARLY__?.take()
  window.__GO_EARLY__ = window.__GO_BUILD__ = undefined
  localStorage.clear()
  sessionStorage.clear()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const failScript = (src = app) => {
  const script = document.createElement('script')
  script.type = 'text/plain'
  script.src = src
  document.head.append(script)
  script.dispatchEvent(new Event('error'))
  script.remove()
}

describe('the watch in the page’s head', () => {
  it('hands the app what went wrong before it started, and stops', () => {
    run()
    const error = new Error('boom')
    window.dispatchEvent(new ErrorEvent('error', { error, message: 'boom' }))
    failScript()
    expect(window.__GO_EARLY__!.url).toBe('http://counts.test')
    expect(window.__GO_EARLY__!.take()).toMatchObject([
      { kind: 'error', value: error },
      { kind: 'load', value: `Did not load: ${app}` },
    ])
    failScript()
    window.dispatchEvent(new Event('load'))
    window.dispatchEvent(new Event('pagehide'))
    vi.advanceTimersByTime(120_000)
    expect(posts).toEqual([])
    expect(window.__GO_EARLY__!.take()).toEqual([])
  })

  it('tells of a script loaded ahead only when the app does not start', () => {
    const failLink = () => {
      const link = document.createElement('link')
      link.rel = 'modulepreload'
      link.href = app
      document.head.append(link)
      link.dispatchEvent(new Event('error'))
      link.remove()
    }
    run()
    failLink()
    expect(window.__GO_EARLY__!.take()).toEqual([])
    run()
    failLink()
    window.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(5000)
    expect(posts[0].problems).toMatchObject([
      { kind: 'start', message: 'Did not load: index-Ab12.js' },
    ])
  })

  it('leaves out other sites’ scripts, which ad blockers stop', () => {
    run()
    failScript('https://static.cloudflareinsights.com/beacon.min.js')
    window.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(10_000)
    expect(posts).toEqual([])
    expect(window.__GO_EARLY__!.take()).toEqual([])
  })

  it('loads the page anew once when a script is gone, and again only after a start', () => {
    sessionStorage.clear()
    run()
    failScript('https://static.cloudflareinsights.com/beacon.min.js')
    expect(reload).not.toHaveBeenCalled()
    failScript()
    window.dispatchEvent(new Event('pagehide'))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(posts).toEqual([])
    window.__GO_EARLY__!.take()
    sessionStorage.setItem('go-start-reload', '1')
    run()
    failScript()
    expect(reload).toHaveBeenCalledTimes(1)
    window.__GO_EARLY__!.take()
    run()
    failScript()
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('minds no picture that did not load', () => {
    sessionStorage.clear()
    document.body.innerHTML =
      '<img src="/wordmark.svg"><p class="boot-tag">Loading</p>'
    run()
    document.querySelector('img')!.dispatchEvent(new Event('error'))
    expect(reload).not.toHaveBeenCalled()
    expect(document.querySelector('.boot-tag')!.textContent).toBe('Loading')
    window.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(5000)
    expect(posts).toEqual([])
    expect(window.__GO_EARLY__!.take()).toEqual([])
  })

  it('tells of a script that did not load, once the page has', () => {
    run()
    failScript()
    window.dispatchEvent(new Event('load'))
    expect(posts).toHaveLength(0)
    vi.advanceTimersByTime(5000)
    window.dispatchEvent(new Event('pagehide'))
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      visit: { n: 1, version: '1.0.0', build: 'b1', pages: {} },
      problems: [
        { kind: 'start', message: 'Did not load: index-Ab12.js', times: 1 },
      ],
    })
  })

  it('tells of an error when the visitor leaves before the app is there', () => {
    run()
    const error = new SyntaxError('Unexpected token')
    error.stack = `SyntaxError: Unexpected token\n    at ${app}:1:9`
    window.dispatchEvent(new ErrorEvent('error', { error, message: 'x' }))
    window.dispatchEvent(new Event('pagehide'))
    expect(posts[0].problems).toMatchObject([
      {
        message: 'Unexpected token',
        stack: expect.stringContaining('index-Ab12.js:1:9'),
      },
    ])
  })

  it('tells at once of a browser without import maps', () => {
    hasImportMaps = false
    run()
    expect(posts[0].problems).toMatchObject([
      { message: 'The browser is too old: no import maps' },
    ])
  })

  it('tells when nothing has started after a minute', () => {
    run()
    window.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(59_000)
    expect(posts).toHaveLength(0)
    vi.advanceTimersByTime(2000)
    expect(posts).toHaveLength(1)
  })

  it('counts no time a computer slept: awake again, it has the rest of the minute', () => {
    document.body.innerHTML = '<span class="boot-tag">Optimizer</span>'
    run()
    vi.advanceTimersByTime(10_000)
    // (as it wakes, each timer that waited is over, once)
    for (let left = vi.getTimerCount(); left; left--)
      vi.advanceTimersToNextTimer()
    expect(document.body.textContent).toBe('Optimizer')
    expect(posts).toHaveLength(0)
    vi.advanceTimersByTime(60_000)
    expect(document.body.textContent).toBe('Takes long.Reload')
    expect(posts).toHaveLength(1)
  })

  describe('says on the loading screen', () => {
    const line = () => document.querySelector('.boot-tag')!
    beforeEach(() => {
      document.body.innerHTML = '<span class="boot-tag">Optimizer</span>'
    })

    it('that a script did not load again, with a way to try once more', () => {
      sessionStorage.clear()
      run()
      failScript()
      expect(line().textContent).toBe('Optimizer')
      expect(reload).toHaveBeenCalledTimes(1)
      // (the page after that reload)
      window.__GO_EARLY__!.take()
      sessionStorage.setItem('go-start-reload', '1')
      run()
      failScript()
      expect(line().textContent).toBe('Did not load.Reload')
      vi.advanceTimersByTime(60_000)
      expect(line().textContent).toBe('Did not load.Reload')
      reload.mockClear()
      line().querySelector('button')!.click()
      expect(reload).toHaveBeenCalledTimes(1)
    })

    it('that it takes long, in the visitor’s language, until the app is there', () => {
      localStorage.setItem('i18nextLng', 'zh-CN')
      run()
      vi.advanceTimersByTime(19_000)
      expect(line().textContent).toBe('Optimizer')
      vi.advanceTimersByTime(2000)
      expect(line().textContent).toBe('时间长。重新加载')
      window.__GO_EARLY__!.take()
      line().textContent = 'Optimizer'
      localStorage.setItem('i18nextLng', 'xx')
      run()
      window.__GO_EARLY__!.take()
      vi.advanceTimersByTime(60_000)
      expect(line().textContent).toBe('Optimizer')
      run()
      vi.advanceTimersByTime(21_000)
      expect(line().textContent).toBe('Takes long.Reload')
    })

    it('nothing else in a browser that is too old, where the page says so', () => {
      hasImportMaps = false
      run()
      vi.advanceTimersByTime(60_000)
      expect(line().textContent).toBe('Optimizer')
    })
  })

  it('tells nothing of a visitor who only left, or who is not counted', () => {
    run()
    window.dispatchEvent(new Event('pagehide'))
    localStorage.setItem('stellar-notrack', '1')
    failScript()
    window.dispatchEvent(new Event('pagehide'))
    expect(posts).toEqual([])
  })
})

describe('a browser that blocks the site’s data', () => {
  const own = {
    localStorage: Object.getOwnPropertyDescriptor(window, 'localStorage')!,
    sessionStorage: Object.getOwnPropertyDescriptor(window, 'sessionStorage')!,
  }
  /** As the page runs it: its text alone */
  const replace = () => new Function(`(${replaceBlockedStorage})()`)()
  const block = (name: keyof typeof own) =>
    Object.defineProperty(window, name, {
      configurable: true,
      get: () => {
        throw new DOMException('Access is denied', 'SecurityError')
      },
    })
  afterEach(() => {
    Object.defineProperties(window, own)
    window.__GO_STORAGE_BLOCKED__ = undefined
  })

  it('gets storage that works like a browser’s until the page closes', () => {
    block('localStorage')
    block('sessionStorage')
    replace()
    expect(window.__GO_STORAGE_BLOCKED__).toBe(true)
    localStorage.setItem('team_1', '{"a":1}')
    localStorage.setItem('length', '7')
    localStorage.setItem('getItem', 'x')
    localStorage.setItem('__proto__', 'y')
    localStorage.removeItem('getItem')
    localStorage.removeItem('length')
    expect(localStorage.getItem('__proto__')).toBe('y')
    localStorage.removeItem('__proto__')
    expect(localStorage.getItem('team_1')).toBe('{"a":1}')
    expect(localStorage.getItem('toString')).toBeNull()
    expect([localStorage.length, localStorage.key(0)]).toEqual([1, 'team_1'])
    expect(localStorage.key(1)).toBeNull()
    expect(Object.entries(localStorage)).toEqual([['team_1', '{"a":1}']])
    const seen = []
    for (const key in localStorage) seen.push(key)
    expect(seen).toEqual(['team_1'])
    expect(sessionStorage.length).toBe(0)
    localStorage.clear()
    expect(localStorage.length).toBe(0)
  })
  it('keeps the browser’s own where it works', () => {
    const { localStorage: before } = window
    replace()
    expect(window.localStorage).toBe(before)
    expect(window.__GO_STORAGE_BLOCKED__).toBeUndefined()
  })
})
