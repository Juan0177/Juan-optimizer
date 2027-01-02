import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isCounted } from './browser'
import type { PageName } from './names'
import names from './names.json'
import type { UsagePost } from './post'
import {
  countPage,
  countProblem,
  countRun,
  countStart,
  countUse,
  isAlso,
  KINDS,
  setCounted,
  startVisits,
  stopVisits,
} from './visit'

const MINUTE = 60_000
let posts: UsagePost[]
let isUp: boolean
let visibility: DocumentVisibilityState
let navigation: string
let address: PageName

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const last = () => posts[posts.length - 1]
const touch = () => window.dispatchEvent(new Event('pointerdown'))
const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}
const hide = () => setVisibility('hidden')
const show = () => setVisibility('visible')

/** The page as the browser opens it: how, and whether the browser has data */
function load(
  how = 'navigate',
  {
    hasData = true,
    onDied,
    version = '1.0.0',
  }: { hasData?: boolean; onDied?: () => void; version?: string } = {}
) {
  navigation = how
  startVisits({
    url: 'https://counts.test',
    version,
    build: 'b1',
    shown: () => 'en',
    page: () => address,
    isTranslated: () => false,
    onDied,
  })
  countStart(() => hasData)
}
/** The page goes, as a browser ends it */
function leavePage() {
  window.dispatchEvent(new Event('pagehide'))
  stopVisits()
}
/** The page goes without a word: its process died */
const die = stopVisits

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z') })
  localStorage.clear()
  sessionStorage.clear()
  posts = []
  isUp = true
  visibility = 'visible'
  address = 'home'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility
  )
  Object.assign(performance, {
    getEntriesByType: () => [{ type: navigation }],
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, { body }: { body: string }) => {
      if (isUp) posts.push(JSON.parse(body))
      return { ok: isUp }
    })
  )
})
afterEach(() => {
  stopVisits()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a visit', () => {
  it('is told when the tab is left: its pages, the parts used and the runs', async () => {
    load()
    countPage('teams')
    await pass(3000)
    countPage('team-kqm')
    countPage('team-kqm')
    countUse('write-rotation')
    countUse('write-rotation')
    const end = countRun('kqm')
    await pass(4250)
    end('done')
    end('failed')
    countRun('kqm')('failed', 'sets')
    countRun('optimize')('stopped')
    hide()
    const { visit } = last()
    expect(visit).toMatchObject({
      version: '1.0.0',
      build: 'b1',
      lang: 'en',
      shown: 'en',
      device: 'desktop',
      hadData: true,
      seconds: 7,
      pages: { teams: [1, 3], 'team-kqm': [1, 4] },
      uses: { 'write-rotation': 2 },
      runs: {
        kqm: { started: 2, done: 1, failed: { sets: 1 }, seconds: [4.3] },
        optimize: { started: 1, stopped: 1 },
      },
    })
  })

  it('counts the time in use only: on screen, and touched in the last two minutes', async () => {
    load()
    countPage('home')
    await pass(5 * MINUTE)
    touch()
    await pass(MINUTE)
    hide()
    expect(last().visit.seconds).toBe(180)
    await pass(10 * MINUTE)
    show()
    await pass(MINUTE)
    hide()
    expect(last().visit.seconds).toBe(240)
    expect(last().visit.pages.home).toEqual([1, 240])
  })

  it('is told early once, then only when there is something new', async () => {
    load()
    await pass(12_000)
    expect(posts).toHaveLength(1)
    countUse('buffs')
    await pass(MINUTE)
    expect(posts).toHaveLength(1)
    await pass(5 * MINUTE)
    expect(posts).toHaveLength(2)
    await pass(20 * MINUTE)
    expect(posts).toHaveLength(2)
    expect(posts.map(({ visit }) => visit.n)).toEqual([1, 2])
    expect(posts[0].visit.id).toBe(posts[1].visit.id)
  })

  it('is none while the page was never on screen', async () => {
    visibility = 'hidden'
    load()
    countPage('home')
    await pass(20 * MINUTE)
    leavePage()
    expect(posts).toHaveLength(0)
    // (nor does it take the day's first from the visit that comes)
    visibility = 'visible'
    load()
    hide()
    expect(last().visit.firsts).toContain('day')
  })

  it('goes on after a reload, and on the page Back leads to', async () => {
    load()
    countPage('teams')
    countUse('buffs')
    leavePage()
    load('reload')
    countPage('teams')
    countUse('buffs')
    leavePage()
    load('back_forward')
    countPage('home')
    leavePage()
    expect(new Set(posts.map(({ visit }) => visit.id)).size).toBe(1)
    expect(last().visit).toMatchObject({
      uses: { buffs: 2 },
      pages: { teams: [1, 0], home: [1, 0] },
    })
    expect(posts.some(({ problems }) => problems)).toBe(false)
  })

  it('is another in the copy of a tab', async () => {
    load()
    countUse('buffs')
    await pass(12_000)
    // (the tab it was copied from is still on screen, and so was its visit in the copy)
    die()
    load('back_forward')
    hide()
    expect(new Set(posts.map(({ visit }) => visit.id)).size).toBe(2)
    expect(last().visit.uses).toEqual({})
    expect(last().problems).toBeUndefined()
  })

  it('ends after half an hour away', async () => {
    load()
    countPage('teams')
    countUse('buffs')
    hide()
    await pass(31 * MINUTE)
    show()
    hide()
    expect(posts).toHaveLength(2)
    expect(posts[1].visit.id).not.toBe(posts[0].visit.id)
    expect(posts[1].visit).toMatchObject({ uses: {}, pages: { teams: [1, 0] } })
    expect(posts[1].visit.firsts).toEqual([])
  })

  describe('come from a site', () => {
    const KEPT = 'stellar-from'
    const openFrom = async (link: string, how?: string) => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue(link)
      load(how)
      await pass(11_000)
    }

    it('whose link opened the app', async () => {
      await openFrom('https://www.reddit.com/r/x/')
      expect(last().visit.from).toBe('reddit.com')
    })

    it('whose link opened another page of this site first', async () => {
      sessionStorage.setItem(KEPT, '"google.com"')
      await openFrom(`${location.origin}/teams/`)
      expect(last().visit.from).toBe('google.com')
    })

    it('that is another one than earlier in this tab', async () => {
      sessionStorage.setItem(KEPT, '"google.com"')
      await openFrom('https://discord.com/')
      expect(last().visit.from).toBe('discord.com')
    })

    it('once: the next visit has none of it', async () => {
      sessionStorage.setItem(KEPT, '"google.com"')
      await openFrom('')
      leavePage()
      await pass(31 * MINUTE)
      await openFrom('')
      expect(last().visit.from).toBeUndefined()
    })

    it('not when a visit goes on, nor is it kept for a later one', async () => {
      await openFrom('')
      leavePage()
      sessionStorage.setItem(KEPT, '"google.com"')
      await openFrom('', 'reload')
      touch()
      await pass(6 * MINUTE)
      expect(last().visit.from).toBeUndefined()
      expect(sessionStorage.getItem(KEPT)).toBeNull()
    })
  })

  it('gets a run that ends in it, also one from the visit before', async () => {
    load()
    const end = countRun('kqm')
    await pass(31 * MINUTE)
    touch()
    end('done')
    hide()
    expect(last().visit.runs).toEqual({
      kqm: { started: 0, done: 1, seconds: [1860] },
    })
  })

  it('is told again, with its errors, when a post was lost', async () => {
    load()
    isUp = false
    countProblem({ kind: 'error', message: 'boom' })
    hide()
    await pass(0)
    expect(posts).toHaveLength(0)
    isUp = true
    show()
    hide()
    expect(last().visit.n).toBe(2)
    expect(last().problems).toMatchObject([{ message: 'boom', times: 1 }])
  })
})

describe('a browser', () => {
  const firstsOn = (day: string) => {
    vi.setSystemTime(new Date(`${day}T08:00:00Z`))
    sessionStorage.clear()
    load()
    leavePage()
    return last().visit.firsts
  }

  it('says whether this is its first visit of the day, week or month', () => {
    // (a Monday)
    expect(firstsOn('2026-12-28')).toEqual(['day', 'week', 'month'])
    expect(firstsOn('2026-12-28')).toEqual([])
    expect(firstsOn('2026-12-31')).toEqual(['day'])
    expect(firstsOn('2027-01-03')).toEqual(['day', 'month'])
    expect(firstsOn('2027-01-04')).toEqual(['day', 'week'])
    expect(posts.some(({ visit }) => visit.steps)).toBe(false)
  })

  it('is a newcomer without data, and says once how far it gets', async () => {
    load('navigate', { hasData: false })
    countUse('import-enka')
    countUse('import-file')
    hide()
    expect(last().visit).toMatchObject({ hadData: false, steps: ['data'] })
    expect(last().visit.firsts).toContain('ever')
    leavePage()

    sessionStorage.clear()
    visibility = 'visible'
    load()
    countUse('team-new')
    countRun('kqm')
    countRun('kqm')
    hide()
    expect(last().visit.firsts).toEqual([])
    expect(last().visit.steps).toEqual(['team', 'run'])
    leavePage()

    vi.setSystemTime(new Date('2026-12-30T08:00:00Z'))
    sessionStorage.clear()
    visibility = 'visible'
    load()
    countUse('team-new')
    hide()
    expect(last().visit.steps).toEqual(['return'])
  })

  it('tells that it came over from a guide, once', () => {
    const referrer = vi.spyOn(document, 'referrer', 'get')
    const usesAfter = (from: string, how?: string) => {
      referrer.mockReturnValue(from)
      load(how)
      hide()
      leavePage()
      visibility = 'visible'
      return last().visit.uses
    }
    const { origin } = location
    expect(usesAfter(`${origin}/hu-tao/`)).toEqual({ 'from-guide': 1 })
    expect(usesAfter(`${origin}/hu-tao/`, 'reload')).toEqual({
      'from-guide': 1,
    })
    sessionStorage.clear()
    for (const from of ['', `${origin}/`, `${origin}/fr/`, 'https://a.test/b/'])
      expect(usesAfter(from)).toEqual({})
  })

  it('sends nothing once switched off, forgets, and can be counted again', async () => {
    localStorage.setItem('stellar-guides', '{}')
    load()
    countUse('buffs')
    setCounted(false)
    expect(isCounted()).toBe(false)
    countUse('buffs')
    countRun('kqm')('done')
    countProblem({ kind: 'crash', message: 'boom' })
    await pass(10 * MINUTE)
    leavePage()
    expect(posts).toHaveLength(0)
    expect(sessionStorage.length).toBe(0)
    expect(Object.keys(localStorage)).toEqual(['stellar-notrack'])

    load()
    countPage('setting')
    setCounted(true)
    expect(isCounted()).toBe(true)
    hide()
    expect(last().visit).toMatchObject({ uses: {}, pages: { setting: [1, 0] } })
  })
})

describe('an error', () => {
  it('is sent soon with the page, the runs going on and the last steps, then counted', async () => {
    load()
    countPage((address = 'team-kqm'))
    await pass(2000)
    countRun('kqm')
    const problem = {
      kind: 'error',
      message: 'boom',
      stack: 'a.js:1:2',
    } as const
    countProblem(problem)
    countProblem(problem)
    await pass(2000)
    expect(posts).toHaveLength(1)
    expect(last().problems).toEqual([
      expect.objectContaining({
        ...problem,
        times: 2,
        page: 'team-kqm',
        running: ['kqm'],
        trail: ['0 team-kqm', '2 run kqm'],
      }),
    ])
    countProblem(problem)
    await pass(2000)
    expect(posts).toHaveLength(1)
    hide()
    expect(last().problems).toMatchObject([{ times: 3 }])
  })

  it('is on the page of the address, also when that fails before it shows', async () => {
    load()
    countPage('teams')
    address = 'team'
    countProblem({ kind: 'crash', message: 'boom' })
    hide()
    expect(last().problems).toMatchObject([{ page: 'team' }])
    expect(last().visit.pages).toEqual({ teams: [1, 0] })
  })

  it('counts as the worst of the traces it leaves', async () => {
    load()
    const key = countProblem({ kind: 'logged', message: 'boom' })!
    isAlso(key, 'crash', 'at Page (a.js:1:2)')
    isAlso(key, 'rejection')
    hide()
    expect(last().problems).toMatchObject([
      { kind: 'crash', components: 'at Page (a.js:1:2)', times: 1 },
    ])
  })

  it('is one of ten kinds a visit tells, a few at a time', async () => {
    load()
    for (let i = 0; i < 20; i++)
      countProblem({ kind: 'error', message: 'x'.repeat(i + 1) })
    await pass(10_000)
    expect(posts.map(({ problems }) => problems?.length)).toEqual([5, 5])
  })

  it('is told of a tab that died, with what it was doing', async () => {
    load()
    countPage('team-kqm')
    countRun('kqm')
    await pass(7000)
    die()
    await pass(60_000)
    load('reload')
    await pass(2000)
    expect(last().problems).toMatchObject([
      {
        kind: 'died',
        message: 'The tab died during kqm',
        page: 'team-kqm',
        running: ['kqm'],
        trail: ['0 team-kqm', '0 run kqm', '5 stopped'],
      },
    ])
    expect(last().visit.runs).toEqual({ kqm: { started: 1 } })
  })

  it('is told of the version that died, what comes after of the one there is now', async () => {
    load()
    countPage('team-kqm')
    await pass(7000)
    die()
    load('reload', { version: '1.0.1' })
    await pass(2000)
    countProblem({ kind: 'error', message: 'later' })
    await pass(2000)
    const told = posts.flatMap(({ visit, problems = [] }) =>
      problems.map(({ kind }) => [visit.version, kind])
    )
    expect(told).toEqual([
      ['1.0.0', 'died'],
      ['1.0.1', 'error'],
    ])
  })

  it('says so where a tab died in a run, not where nothing ran or the page was left', async () => {
    const onDied = vi.fn()
    load()
    countPage('team-kqm')
    await pass(7000)
    die()
    load('reload', { onDied })
    expect(onDied).not.toHaveBeenCalled()
    countRun('kqm')
    await pass(7000)
    leavePage()
    load('reload', { onDied })
    expect(onDied).not.toHaveBeenCalled()
    countPage('team-kqm')
    countRun('kqm')
    await pass(7000)
    die()
    load('reload', { onDied })
    expect(onDied).toHaveBeenCalledExactlyOnceWith(['kqm'])
  })

  it('is no death in the first seconds, when a reload can say nothing either', async () => {
    load()
    countPage('home')
    await pass(700)
    // (Firefox: the page is kept as it has loaded)
    window.dispatchEvent(new Event('pageshow'))
    await pass(1300)
    die()
    load('reload')
    await pass(2000)
    die()
    load('reload')
    await pass(2000)
    hide()
    expect(posts.some(({ problems }) => problems)).toBe(false)
  })

  it('is a death with nothing running, once the page was there for some seconds', async () => {
    load()
    countPage('home')
    await pass(6000)
    die()
    load('reload')
    await pass(2000)
    expect(last().problems).toMatchObject([
      { kind: 'died', message: 'The tab died with nothing running, on home' },
    ])
  })

  it('is no death when the page asked for the reload, unless that was called off', async () => {
    const navigation = new EventTarget()
    vi.stubGlobal('navigation', navigation)
    const navigate = (navigationType: string) =>
      navigation.dispatchEvent(
        Object.assign(new Event('navigate'), { navigationType })
      )
    load()
    countPage('team-kqm')
    await pass(7000)
    navigate('reload')
    // (a slow one: the page goes on until the new one is there)
    await pass(12_000)
    die()
    load('reload')
    await pass(7000)
    expect(posts.some(({ problems }) => problems)).toBe(false)
    navigate('reload')
    await pass(40_000)
    navigate('push')
    die()
    load('reload')
    await pass(2000)
    expect(last().problems).toMatchObject([{ kind: 'died' }])
  })

  it('is no death when the computer was off for long', async () => {
    load()
    await pass(7000)
    die()
    vi.setSystemTime(Date.now() + 15 * MINUTE)
    load('reload')
    await pass(2000)
    hide()
    expect(posts.some(({ problems }) => problems)).toBe(false)
  })

  it('has its kinds in the order of the names', () => {
    expect(KINDS).toEqual(Object.keys(names.problems))
  })
})
