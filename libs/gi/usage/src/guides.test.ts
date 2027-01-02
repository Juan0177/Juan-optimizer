import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countGuide } from './guides'
import type { GuidePost } from './post'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HERE = location.origin

let posts: GuidePost['guide'][]
let visibility: DocumentVisibilityState
let referrer: string
let navigation: string
let unlisten: (() => void)[]

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}
const hide = () => setVisibility('hidden')
const show = () => setVisibility('visible')
const scroll = () => window.dispatchEvent(new Event('scroll'))

/** The browser opens a page by a link at `from` */
function load(page: string, from = '', how = 'navigate') {
  referrer = from
  navigation = how
  countGuide(page, 'calculated')
}
/** The page goes: what listens on it goes along */
function leave() {
  window.dispatchEvent(new Event('pagehide'))
  for (const end of unlisten.splice(0)) end()
}
/** All it told of one look */
const sumOf = (name: 'views' | 'visitors' | 'stayed' | 'seconds' | 'toApp') =>
  posts.reduce((sum, post) => sum + (post[name] ?? 0), 0)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-02T10:00:00Z') })
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('stellar-usage-url', 'https://counts.test')
  document.documentElement.lang = 'en'
  posts = []
  unlisten = []
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility
  )
  vi.spyOn(document, 'referrer', 'get').mockImplementation(() => referrer)
  Object.assign(performance, { getEntriesByType: () => [{ type: navigation }] })
  for (const target of [window, document] as EventTarget[]) {
    const listen = target.addEventListener.bind(target)
    vi.spyOn(target, 'addEventListener').mockImplementation(
      (...args: Parameters<EventTarget['addEventListener']>) => {
        listen(...args)
        unlisten.push(() => target.removeEventListener(...args))
      }
    )
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, { body }: { body: string }) => {
      posts.push(JSON.parse(body).guide)
      return { ok: true }
    })
  )
})
afterEach(() => {
  history.replaceState(null, '', '/')
  for (const end of unlisten) end()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('a look at a guide', () => {
  it('is told after ten seconds, then only what came since', async () => {
    load('hu-tao/', 'https://www.google.com/')
    await pass(10 * SECOND)
    expect(posts).toEqual([
      {
        ...{ page: 'hu-tao', lang: 'en', shown: 'en', device: 'desktop' },
        ...{ who: 'new', from: 'google.com', isEntry: true },
        ...{ views: 1, visitors: 1, stayed: 1, seconds: 10 },
      },
    ])
    await pass(20 * SECOND)
    hide()
    expect(posts[1]).toEqual({
      ...{ page: 'hu-tao', lang: 'en', shown: 'en', device: 'desktop' },
      ...{ who: 'new', from: 'google.com', isEntry: true, seconds: 20 },
    })
    show()
    await pass(3 * SECOND)
    leave()
    expect(posts).toHaveLength(2)
  })

  it('is told when it is left before that', async () => {
    load('teams/', 'https://www.google.com/')
    await pass(4 * SECOND)
    hide()
    await pass(MINUTE)
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ page: 'teams', views: 1, seconds: 4 })
    expect(posts[0]).not.toHaveProperty('stayed')
    show()
    await pass(6 * SECOND)
    expect(posts[1]).toMatchObject({ stayed: 1, seconds: 6 })
    expect(posts[1]).not.toHaveProperty('views')
  })

  it('counts the time in use only: two minutes after the last scroll it is none', async () => {
    load('hu-tao/')
    await pass(5 * MINUTE)
    scroll()
    await pass(MINUTE)
    leave()
    expect(sumOf('seconds')).toBe(3 * 60)
  })

  it('counts from when it is on screen', async () => {
    visibility = 'hidden'
    load('hu-tao/')
    await pass(MINUTE)
    expect(posts).toEqual([])
    show()
    await pass(4 * SECOND)
    leave()
    expect(posts).toMatchObject([{ views: 1, seconds: 4 }])
  })

  it('is another one when the page is gone back to, and hours later', async () => {
    load('hu-tao/', 'https://www.google.com/')
    await pass(5 * SECOND)
    window.dispatchEvent(new Event('pagehide'))
    await pass(MINUTE)
    window.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true })
    )
    await pass(5 * SECOND)
    hide()
    expect(posts).toMatchObject([
      { views: 1, isEntry: true },
      { views: 1, isEntry: false, from: 'google.com' },
    ])
    await pass(3 * 60 * MINUTE)
    show()
    await pass(5 * SECOND)
    hide()
    expect(posts[2]).toMatchObject({ views: 1, isEntry: true })
    expect(posts[2]).not.toHaveProperty('from')
  })
})

describe('a visit', () => {
  const lookAt = async (page: string, from?: string, how?: string) => {
    load(page, from, how)
    await pass(5 * SECOND)
    leave()
    return posts.at(-1)
  }

  it('goes on with the next pages, for half an hour', async () => {
    await lookAt('hu-tao/', 'https://www.google.com/')
    await pass(20 * MINUTE)
    const next = { views: 1, isEntry: false, from: 'google.com' }
    expect(await lookAt('teams/', `${HERE}/hu-tao/`)).toMatchObject(next)
    expect(await lookAt('teams/', `${HERE}/hu-tao/`, 'reload')).toMatchObject(
      next
    )
    await pass(40 * MINUTE)
    const later = await lookAt('teams/', `${HERE}/hu-tao/`, 'reload')
    expect(later).toMatchObject({ isEntry: true, who: 'new' })
    expect(later).not.toHaveProperty('from')
    expect(sumOf('visitors')).toBe(1)
  })

  it('is none of its own in a tab opened from another guide', async () => {
    const look = await lookAt('teams/', `${HERE}/hu-tao/`)
    expect(look).toMatchObject({ views: 1, isEntry: false })
    expect(look).not.toHaveProperty('visitors')
  })

  it.each([
    '/',
    '/fr/',
    '/zh-hans/',
  ])('comes from the app at %s', async (path) => {
    expect(await lookAt('hu-tao/', `${HERE}${path}`)).toMatchObject({
      ...{ isEntry: true, from: 'app' },
    })
  })

  it('comes from no site after a reload', async () => {
    const look = await lookAt('hu-tao/', 'https://t.co/abc', 'reload')
    expect(look).toMatchObject({ isEntry: true })
    expect(look).not.toHaveProperty('from')
  })

  it('tells who is new, back again, or has been in the app', async () => {
    const DAY = 24 * 60 * MINUTE
    expect(await lookAt('hu-tao/')).toMatchObject({ who: 'new', visitors: 1 })
    await pass(DAY)
    expect(await lookAt('hu-tao/')).toMatchObject({ who: 'back', visitors: 1 })
    localStorage.setItem('stellar-usage', '{}')
    await pass(DAY)
    expect(await lookAt('hu-tao/')).toMatchObject({ who: 'player' })
  })
})

it('counts who goes on to the app, once, and a calculator’s answers', async () => {
  history.replaceState(null, '', '/genshin-dps-calculator/')
  load('genshin-dps-calculator/')
  document.body.innerHTML =
    '<a id="guide" href="/teams/">Teams</a><a id="app" href="/#/teams"><b>Open</b></a>'
  for (const link of document.querySelectorAll('a'))
    link.onclick = (event) => event.preventDefault()
  const click = (what: string) =>
    document.querySelector<HTMLElement>(what)!.click()
  click('#guide')
  hide()
  expect([sumOf('toApp'), sumOf('stayed')]).toEqual([0, 1])
  show()
  click('#app b')
  click('#app b')
  document.dispatchEvent(new Event('calculated'))
  document.dispatchEvent(new Event('calculated'))
  hide()
  expect(posts[1]).toMatchObject({ toApp: 1, calculated: 2 })
  expect(sumOf('stayed')).toBe(1)
})

it('has left at once who only followed a link to another site', async () => {
  load('hu-tao/')
  document.body.innerHTML = '<a href="https://kqm.test/">KQM</a>'
  const link = document.querySelector('a')!
  link.onclick = (event) => event.preventDefault()
  link.click()
  leave()
  expect(posts).toHaveLength(1)
  expect(posts[0]).not.toHaveProperty('stayed')
})

describe('the page for addresses that don’t exist', () => {
  it.each([
    ['/hutao', 'missing/hutao'],
    ['/Teams/hu-tao-best/', 'missing/teams/hu-tao-best'],
    ['/a.php', 'missing'],
    ['/who%40mail', 'missing'],
  ])('tells of %s', async (wanted, page) => {
    history.replaceState(null, '', wanted)
    load('404.html')
    leave()
    expect(posts).toMatchObject([{ page }])
  })
})

it('counts nothing in a browser that is not counted, nor on other sites', async () => {
  localStorage.setItem('stellar-notrack', '1')
  load('hu-tao/')
  leave()
  localStorage.clear()
  load('hu-tao/')
  leave()
  expect(posts).toEqual([])
  expect(localStorage).toHaveLength(0)
})
