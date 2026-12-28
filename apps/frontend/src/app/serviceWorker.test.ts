// @vitest-environment node

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const HOUR = 60 * 60 * 1000
const SITE = 'https://site.test'
const source = readFileSync(resolve(__dirname, '../../public/sw.js'), 'utf8')

type Reply = { body: string; type?: string; status?: number }
/** A response of the site itself (as are its copies) */
function sent({ body, type = 'text/javascript', status = 200 }: Reply) {
  const own = (res: Response): Response =>
    Object.defineProperties(res, {
      type: { value: 'basic' },
      clone: { value: () => own(Response.prototype.clone.call(res)) },
    })
  return own(new Response(body, { status, headers: { 'content-type': type } }))
}

/** A browser's caches: they outlive the workers, one of which is started per build */
function browser() {
  const stores = new Map<string, Map<string, Response>>()
  const urlOf = (req: Request | string) =>
    new URL(typeof req === 'string' ? req : req.url, SITE).href
  const cacheOf = (name: string) => {
    const entries = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, entries)
    return {
      match: async (req: Request) => entries.get(urlOf(req))?.clone(),
      put: async (req: Request, res: Response) =>
        void entries.set(urlOf(req), res),
      delete: async (req: Request) => entries.delete(urlOf(req)),
      keys: async () => [...entries.keys()].map((url) => new Request(url)),
    }
  }
  const caches = {
    open: async (name: string) => cacheOf(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (req: Request) => {
      for (const entries of stores.values()) {
        const hit = entries.get(urlOf(req))
        if (hit) return hit.clone()
      }
      return undefined
    },
  }
  const names = () =>
    Object.fromEntries(
      [...stores].map(([name, entries]) => [
        name,
        [...entries.keys()]
          .filter((url) => !url.includes('__go-sw'))
          .map((url) => url.slice(SITE.length)),
      ])
    )
  return { caches, names }
}

function worker(
  { caches }: ReturnType<typeof browser>,
  site: Map<string, Reply>,
  { build = 'b1', code = '', texts = 't1' } = {}
) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const asked: string[] = []
  const enable = vi.fn(async () => undefined)
  const self = {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener
    },
    location: { origin: SITE },
    clients: { claim: async () => undefined },
    skipWaiting: vi.fn(),
    registration: { navigationPreload: { enable } },
  }
  const reply = (url: string) => {
    asked.push(url.slice(SITE.length))
    const found = site.get(url.slice(SITE.length))
    if (!found) throw new TypeError('offline')
    return sent(found)
  }
  class SiteRequest extends Request {
    constructor(input: string) {
      super(new URL(input, SITE))
    }
  }
  new Function(
    'self',
    'caches',
    'fetch',
    'Request',
    source
      .replaceAll('__GO_BUILD_ID__', build)
      .replaceAll('__GO_CODE_FILES__', code)
      .replaceAll('__GO_LOCALES_VERSION__', texts)
  )(self, caches, async (req: Request) => reply(req.url), SiteRequest)
  const send = async (type: string, event: object) => {
    const pending: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    listeners[type]({
      ...event,
      waitUntil: (p: Promise<unknown>) => pending.push(p),
      respondWith: (p: Promise<Response>) => {
        answer = p
      },
    })
    const res = await answer
    const body = await res?.text()
    for (const p of pending) await p
    return body
  }
  return {
    asked,
    enable,
    activate: () => send('activate', {}),
    tidy: () => send('message', { data: 'tidy' }),
    file: (path: string) =>
      send('fetch', { request: new Request(`${SITE}${path}`) }),
    page: (preloadResponse?: Promise<Response | undefined>) => {
      const request = Object.defineProperty(new Request(`${SITE}/`), 'mode', {
        value: 'navigate',
      })
      return send('fetch', { request, preloadResponse })
    },
  }
}

describe('service worker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000 * HOUR })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const app = '/assets/app-AAAAAAAA.js'
  const team = '/assets/team-BBBBBBBB.js'
  const picture = '/assets/icon-CCCCCCCC.webp'
  const text = '/assets/locales/en/ui.json?v=t1'
  const icon = '/favicon.png'
  const site = () =>
    new Map<string, Reply>([
      ['/', { body: 'page 1', type: 'text/html' }],
      [app, { body: 'app' }],
      [team, { body: 'team' }],
      [picture, { body: 'icon', type: 'image/webp' }],
      [text, { body: 'text', type: 'application/json' }],
      [icon, { body: 'favicon', type: 'image/png' }],
    ])

  it('asks once more for a file that failed to come', async () => {
    const live = site()
    const get = live.get.bind(live)
    let fails = 1
    live.get = (path) => (fails-- > 0 ? undefined : get(path))
    const sw = worker(browser(), live)
    expect(await sw.file(app)).toBe('app')
    expect(sw.asked).toEqual([app, app])
    fails = 2
    await expect(sw.file(team)).rejects.toThrow('offline')
    expect(await sw.file(team)).toBe('team')
  })

  it('asks the network when the cache can not be read', async () => {
    const user = browser()
    user.caches.open = async () => {
      throw new Error('no cache')
    }
    const sw = worker(user, site())
    expect(await sw.file(app)).toBe('app')
    expect(await sw.file(icon)).toBe('favicon')
    expect(await sw.page()).toBe('page 1')
  })

  it('leaves the answers of the site’s services to the network', async () => {
    const live = site()
    live.set('/api/enka/1', { body: 'a showcase', type: 'application/json' })
    const user = browser()
    const sw = worker(user, live)
    expect(await sw.file('/api/enka/1')).toBeUndefined()
    expect(sw.asked).toEqual([])
    expect(user.names()).toEqual({})
  })

  it('shows a file without a version from the cache, and fetches it for the next time', async () => {
    const live = site()
    const sw = worker(browser(), live)
    expect(await sw.file(icon)).toBe('favicon')
    live.set(icon, { body: 'new favicon', type: 'image/png' })
    expect(await sw.file(icon)).toBe('favicon')
    expect(await sw.file(icon)).toBe('new favicon')
  })

  it('asks once for a file that never changes, over several deploys', async () => {
    const user = browser()
    const live = site()
    let sw = worker(user, live, { build: 'b1', code: 'app-AAAAAAAA.js' })
    await sw.activate()
    for (const path of [app, picture, team])
      expect(await sw.file(path)).toBe(live.get(path)?.body)
    await sw.tidy()
    for (const build of ['b2', 'b3', 'b4']) {
      vi.setSystemTime(Date.now() + 30 * HOUR)
      sw = worker(user, live, { build, code: 'app-AAAAAAAA.js' })
      await sw.activate()
      await sw.page()
      expect(await sw.file(app)).toBe('app')
      expect(await sw.file(picture)).toBe('icon')
      await sw.tidy()
      expect(sw.asked).toEqual(['/'])
    }
    // (a script the builds no longer have went, a day after it was cached)
    expect(user.names()['go-files']).toEqual([app, picture])
    expect(Object.keys(user.names()).sort()).toEqual([
      'go-cache-b4',
      'go-files',
    ])
  })

  it('takes over what the workers before kept in a cache per build', async () => {
    const user = browser()
    const old = await user.caches.open('go-cache-b0')
    const kept = (body: string) =>
      new Response(body, { headers: { 'x-go-cached-at': `${Date.now()}` } })
    await old.put(new Request(`${SITE}/`), kept('page 0'))
    await old.put(new Request(SITE + app), kept('app'))
    await old.put(new Request(SITE + picture), kept('icon'))
    await old.put(new Request(SITE + team), kept('team'))
    vi.setSystemTime(Date.now() + 30 * HOUR)
    const sw = worker(user, site(), { build: 'b1', code: 'app-AAAAAAAA.js' })
    await sw.activate()
    expect(await sw.file(app)).toBe('app')
    expect(sw.asked).toEqual([])
    await sw.tidy()
    expect(user.names()).toEqual({
      'go-cache-b1': [],
      'go-files': [app, picture],
    })
  })

  it('checks a text once more at its second use, then no more', async () => {
    const user = browser()
    const live = site()
    const sw = worker(user, live)
    expect(await sw.file(text)).toBe('text')
    live.set(text, { body: 'text, corrected', type: 'application/json' })
    expect(await sw.file(text)).toBe('text')
    expect(await sw.file(text)).toBe('text, corrected')
    expect(await sw.file(text)).toBe('text, corrected')
    expect(sw.asked).toEqual([text, text])
  })

  it('drops the texts of another version after a day', async () => {
    const user = browser()
    await worker(user, site()).file(text)
    await worker(user, site(), { build: 'b2', texts: 't2' }).tidy()
    expect(user.names()['go-files']).toEqual([text])
    vi.setSystemTime(Date.now() + 25 * HOUR)
    await worker(user, site(), { build: 'b3', texts: 't2' }).tidy()
    expect(user.names()['go-files']).toEqual([])
  })

  it('never keeps a page sent in a script’s place, or an error', async () => {
    const user = browser()
    const live = site()
    live.set(app, { body: '<html>', type: 'text/html; charset=utf-8' })
    live.set(team, { body: 'gone', status: 404 })
    const sw = worker(user, live)
    await sw.file(app)
    await sw.file(team)
    expect(user.names()['go-files']).toEqual([])
  })

  it('shows the live page, the one asked for while it started if there is one', async () => {
    const user = browser()
    const live = site()
    const sw = worker(user, live)
    await sw.activate()
    expect(sw.enable).toHaveBeenCalled()
    expect(await sw.page()).toBe('page 1')
    const early = sent({ body: 'page 2', type: 'text/html' })
    expect(await sw.page(Promise.resolve(early))).toBe('page 2')
    expect(sw.asked).toEqual(['/'])
    // offline: the last page, also right after an update
    live.delete('/')
    expect(await sw.page(Promise.reject(new TypeError('offline')))).toBe(
      'page 2'
    )
    expect(await worker(user, live, { build: 'b2' }).page()).toBe('page 2')
  })
})
