import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'
import { openTestDb } from './testDb'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'

let database: ReturnType<typeof openTestDb>
const rows = (sql: string) => database.rows(sql)

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-28T10:00:00Z') })
  database = openTestDb()
  return () => {
    vi.useRealTimers()
    database.close()
  }
})

const visit = {
  id: 'abcdef0123456789abcdef01',
  n: 1,
  version: '1.131.0',
  build: 'c0ffee1-abc',
  lang: 'fr',
  shown: 'en',
  device: 'desktop',
  hadData: false,
  firsts: ['day', 'week', 'month', 'ever'],
  seconds: 40,
  pages: { home: [1, 10], 'team-kqm': [2, 30] },
  uses: { 'team-new': 1 },
  runs: { kqm: { started: 1 } },
}
const problem = {
  kind: 'logged',
  message: 'TypeError: x is undefined',
  stack: 'at f (app-1.js:1:200)\nat g (app-1.js:1:900)',
  times: 1,
  page: 'team-kqm',
  running: ['kqm'],
  trail: ['0 home', '12 run kqm', '14 kqm failed: memory'],
  heap: 900,
  limit: 1074,
  memory: 8,
  cores: 12,
}

function send(
  body: unknown,
  headers: Record<string, string> = {},
  env: Partial<Parameters<typeof worker.fetch>[1]> = {},
  method = 'POST'
) {
  const request = new Request('https://stellaroptimizer.com/api/usage', {
    method,
    headers: {
      Origin: 'https://stellaroptimizer.com',
      'User-Agent': CHROME,
      ...headers,
    },
    ...(method === 'POST' && {
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  })
  Object.assign(request, { cf: { country: 'IN' } })
  return worker.fetch(request, { DB: database.db, ...env })
}

describe('takes what a page tells', () => {
  it('keeps the visit with where and on what it was, and answers the page', async () => {
    const answer = await send({ visit })
    expect(answer.status).toBe(204)
    expect(answer.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://stellaroptimizer.com'
    )
    const [row, ...others] = rows('SELECT * FROM visit')
    expect(others).toEqual([])
    expect(row).toEqual({
      id: visit.id,
      day: '2026-12-28',
      began: Date.now() / 60_000,
      seen: Date.now() / 60_000,
      site: 'released',
      n: 1,
      version: '1.131.0',
      build: 'c0ffee1-abc',
      country: 'IN',
      lang: 'fr',
      shown: 'en',
      translated: 0,
      device: 'desktop',
      browser: 'Chrome 159',
      os: 'Windows',
      source: '',
      had_data: 0,
      firsts: '["day","week","month","ever"]',
      steps: '[]',
      seconds: 40,
      pages: '{"home":[1,10],"team-kqm":[2,30]}',
      uses: '{"team-new":1}',
      runs: '{"kqm":{"started":1}}',
    })
  })

  it('goes by the latest post of a visit, whatever order they come in', async () => {
    await send({ visit: { ...visit, n: 3, seconds: 300 } })
    vi.setSystemTime(Date.parse('2026-12-29T00:10:00Z'))
    await send({ visit: { ...visit, n: 2, seconds: 100 } })
    expect(rows('SELECT day, n, seconds FROM visit')).toEqual([
      { day: '2026-12-28', n: 3, seconds: 300 },
    ])
    await send({ visit: { ...visit, n: 4, seconds: 400, steps: ['team'] } })
    expect(rows('SELECT day, n, seconds, steps FROM visit')).toEqual([
      { day: '2026-12-28', n: 4, seconds: 400, steps: '["team"]' },
    ])
  })

  it('knows when a visit was first and last heard from', async () => {
    const minute = Date.now() / 60_000
    await send({ visit })
    vi.setSystemTime(Date.now() + 7.9 * 60_000)
    await send({ visit: { ...visit, n: 2 } })
    vi.setSystemTime(Date.now() + 60_000)
    await send({ visit: { ...visit, n: 1 } })
    expect(rows('SELECT began, seen FROM visit')).toEqual([
      { began: minute, seen: minute + 7 },
    ])
  })

  it('takes no name it does not know, and no text where a code belongs', async () => {
    await send({
      visit: {
        ...visit,
        version: 'my name is',
        lang: '<b>x</b>',
        shown: 'english, please',
        from: 'https://a.b/c?d=e',
        device: 'toaster',
        firsts: ['day', 'day', 'hour', 7],
        steps: 'team',
        seconds: 1e12,
        pages: {
          home: [1e9, -4],
          'teams/abc': [1, 1],
          tools: 'x',
          doc: [0, 9],
        },
        uses: { undo: 2, 'secret text': 1, snow: '3', constructor: 1 },
        runs: {
          kqm: {
            started: 2,
            done: 1,
            failed: { memory: 1, 'my text': 3 },
            seconds: [2.345, -1, 'x', ...Array(40).fill(1)],
            more: 1,
          },
          mine: { started: 1 },
        },
        mail: 'someone',
      },
    })
    const [row] = rows('SELECT * FROM visit')
    expect(row).toMatchObject({
      version: '',
      lang: '',
      shown: '',
      source: '',
      device: 'desktop',
      firsts: '["day"]',
      steps: '[]',
      seconds: 86_400,
      pages: '{"home":[100000,0]}',
      uses: '{"undo":2}',
    })
    expect(JSON.parse(String(row['runs']))).toEqual({
      kqm: {
        started: 2,
        done: 1,
        failed: { memory: 1 },
        seconds: [2.3, ...Array(19).fill(1)],
      },
    })
    expect(JSON.stringify(row)).not.toMatch(/text|someone|please|toaster/)
  })

  it('takes the post of a page that never started', async () => {
    await send(
      {
        visit: {
          ...{ id: '19b6f2a8c3d1f0e2b', n: 1, version: '', build: '' },
          ...{ lang: 'zh-tw', shown: 'en', device: '', seconds: 61 },
          ...{ pages: {}, uses: {}, runs: {} },
        },
        problems: [
          {
            kind: 'start',
            message: 'The browser is too old: no import maps',
            stack: '',
            times: 1,
          },
        ],
      },
      {
        Origin: 'https://gi-beta74.github.io',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 9; SM-G950F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/12.0 Chrome/79.0.3945.136 Mobile Safari/537.36',
      }
    )
    expect(rows('SELECT * FROM visit')).toMatchObject([
      {
        site: 'beta',
        lang: 'zh-hant',
        device: 'phone',
        browser: 'Samsung Internet 12',
        os: 'Android',
        had_data: null,
      },
    ])
    expect(rows('SELECT message FROM problem')).toEqual([
      { message: 'The browser is too old: no import maps' },
    ])
  })
})

describe('a look at a guide', () => {
  const guide = {
    ...{ page: 'teams/hu-tao-furina-xilonen-yelan', lang: 'pt-BR' },
    ...{ shown: 'zh-Hans', device: 'phone', who: 'new' },
    ...{ from: 'google.com', isEntry: true },
    ...{ views: 1, visitors: 1, stayed: 1, seconds: 10 },
  }
  const told = async (body: unknown, headers = {}) => {
    const writeDataPoint = vi.fn()
    const answer = await send(body, headers, { GUIDES: { writeDataPoint } })
    expect(rows('SELECT * FROM visit')).toEqual([])
    return [answer.status, ...writeDataPoint.mock.calls.flat()]
  }

  it('is kept apart from the visits, in the order the viewer reads', async () => {
    expect(await told({ guide })).toEqual([
      204,
      {
        indexes: [guide.page],
        blobs: [
          ...['released', guide.page, 'zh-Hans', 'pt', 'google.com', 'IN'],
          ...['phone', 'Chrome 159', 'Windows', 'new', 'yes'],
        ],
        doubles: [1, 1, 1, 10, 0, 0],
      },
    ])
    const { from, isEntry, views, visitors, ...later } = guide
    const [, { blobs, doubles }] = await told({
      guide: { ...later, toApp: 1, calculated: 2 },
    })
    expect(blobs.slice(-2)).toEqual(['new', ''])
    expect(doubles).toEqual([0, 0, 1, 10, 1, 2])
  })

  it('has no text in it but names, codes and a page’s address', async () => {
    const [, { blobs, doubles }] = await told({
      guide: {
        ...{ page: 'missing/hutao', lang: '<b>', shown: 'my name' },
        ...{ device: 'toaster', who: 'back', from: 'https://a.b/?c=d' },
        ...{ isEntry: 'yes', views: '3', seconds: 1e12, mail: 'someone' },
      },
    })
    expect(blobs).toEqual([
      ...['released', 'missing/hutao', '', '', '', 'IN', ''],
      ...['Chrome 159', 'Windows', 'back', ''],
    ])
    expect(doubles).toEqual([0, 0, 0, 86_400, 0, 0])
  })

  it.each([
    ['an address that is none', { ...guide, page: 'teams/Hu Tao?' }],
    ['one that is too long', { ...guide, page: 'a'.repeat(97) }],
    ['nobody we know', { ...guide, who: 'someone' }],
  ])('refuses %s', async (_, wrong) => {
    expect(await told({ guide: wrong })).toEqual([400])
  })

  it('is none when it is a machine’s', async () => {
    const agent = `${CHROME} (compatible; Google-InspectionTool/1.0;)`
    expect(await told({ guide }, { 'User-Agent': agent })).toEqual([204])
  })

  it('needs no dataset to be answered', async () => {
    expect((await send({ guide })).status).toBe(204)
  })
})

describe('errors', () => {
  it('leaves out a file an ad blocker stopped, but none of the site’s', async () => {
    const files = ['beacon.min.js', 'page', 'index-Ab_1-2.js', 'index-Ab12.css']
    await send({
      visit,
      problems: files.map((file) => ({
        kind: 'load',
        message: `Did not load: ${file}`,
      })),
    })
    expect(rows('SELECT message FROM problem ORDER BY message')).toEqual([
      { message: 'Did not load: index-Ab12.css' },
      { message: 'Did not load: index-Ab_1-2.js' },
    ])
  })

  it('keeps an error once for its build, and each visit it came in', async () => {
    await send({ visit, problems: [problem] })
    await send({
      visit: { ...visit, id: 'b'.repeat(24) },
      problems: [{ ...problem, page: 'home', running: [], trail: [] }],
    })
    await send({
      visit: { ...visit, id: 'c'.repeat(24), build: 'another' },
      problems: [problem],
    })
    expect(rows('SELECT build, message, stack FROM problem')).toHaveLength(2)
    expect(
      rows("SELECT * FROM problem_visit WHERE page = 'team-kqm'")
    ).toHaveLength(2)
    expect(
      rows(`SELECT * FROM problem_visit WHERE visit = '${visit.id}'`)
    ).toEqual([
      {
        problem: expect.any(String),
        visit: visit.id,
        day: '2026-12-28',
        kind: 'logged',
        times: 1,
        page: 'team-kqm',
        running: '["kqm"]',
        trail: '["0 home","12 run kqm","14 kqm failed: memory"]',
        heap: 900,
        heap_limit: 1074,
        memory: 8,
        cores: 12,
      },
    ])
  })

  it('counts it again in the same visit, and as a crash once it was one', async () => {
    await send({ visit, problems: [problem] })
    await send({
      visit: { ...visit, n: 2 },
      problems: [
        {
          ...problem,
          kind: 'crash',
          times: 4,
          components: 'at Team (app-1.js:2:3)',
        },
      ],
    })
    await send({ visit: { ...visit, n: 1 }, problems: [problem] })
    expect(rows('SELECT kind, times FROM problem_visit')).toEqual([
      { kind: 'crash', times: 4 },
    ])
    expect(rows('SELECT components FROM problem')).toEqual([
      { components: 'at Team (app-1.js:2:3)' },
    ])
  })

  it('leaves out whose it is, and what is no error or no trail of ours', async () => {
    await send({
      visit,
      problems: [
        {
          ...problem,
          message:
            'Failed for HuTao: https://stellaroptimizer.com/#/teams/myteam?uid=812345678',
          stack: 'at f (https://stellaroptimizer.com/assets/app-1.js:1:200)',
          trail: ['0 home', '3 hello there', 'x', '9 undo; drop'],
          running: ['kqm', 'mine'],
          page: 'teams/myteam',
        },
        { kind: 'gossip', message: 'x' },
        'x',
      ],
    })
    const kept = JSON.stringify([
      rows('SELECT * FROM problem'),
      rows('SELECT * FROM problem_visit'),
    ])
    expect(kept).not.toMatch(
      /HuTao|myteam|812345678|hello|drop|gossip|mine|https/
    )
    expect(rows('SELECT stack FROM problem')).toEqual([
      { stack: 'at f (app-1.js:1:200)' },
    ])
    expect(rows('SELECT trail, running, page FROM problem_visit')).toEqual([
      { trail: '["0 home"]', running: '["kqm"]', page: '' },
    ])
  })

  it('keeps nothing of a post that can not be kept whole', async () => {
    rows('DROP TABLE problem_visit')
    await expect(send({ visit, problems: [problem] })).rejects.toThrow()
    expect(rows('SELECT * FROM visit')).toEqual([])
  })
})

describe('refuses', () => {
  it.each([
    ['another site', { Origin: 'https://evil.example' }, 403],
    [
      'a site named like ours',
      { Origin: 'https://stellaroptimizer.com.evil.example' },
      403,
    ],
    ['no origin', { Origin: '' }, 403],
    [
      'a machine, which it tells nothing',
      { 'User-Agent': 'Googlebot/2.1' },
      204,
    ],
    ['no browser at all', { 'User-Agent': '' }, 204],
  ])('%s', async (_, headers, status) => {
    expect((await send({ visit }, headers)).status).toBe(status)
    expect(rows('SELECT * FROM visit')).toEqual([])
  })

  it.each([
    ['what is no JSON', '{', 400],
    ['a list', '[]', 400],
    ['nothing', 'null', 400],
    ['a visit without its number', { visit: { ...visit, id: 'x' } }, 400],
    ['more than a page may send', 'x'.repeat(70_000), 413],
  ])('%s', async (_, body, status) => {
    expect((await send(body)).status).toBe(status)
    expect(rows('SELECT * FROM visit')).toEqual([])
  })

  it('too many posts from one address, which it only knows by a hash', async () => {
    const limit = vi.fn(async () => ({ success: false }))
    const answer = await send(
      { visit },
      { 'CF-Connecting-IP': '203.0.113.7' },
      { LIMITER: { limit } }
    )
    expect(answer.status).toBe(429)
    expect(limit).toHaveBeenCalledWith({
      key: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(rows('SELECT * FROM visit')).toEqual([])
  })

  it('other addresses and methods; a browser may ask first', async () => {
    const elsewhere = new Request('https://stellaroptimizer.com/api/usage/all')
    expect((await worker.fetch(elsewhere, { DB: database.db })).status).toBe(
      404
    )
    expect((await send(undefined, {}, {}, 'GET')).status).toBe(405)
    expect((await send(undefined, {}, {}, 'OPTIONS')).status).toBe(204)
  })
})

describe('each night', () => {
  const night = (at: string) =>
    worker.scheduled({ scheduledTime: Date.parse(at) }, { DB: database.db })
  const totals = (kind: string) =>
    rows(
      `SELECT name, visits, times, seconds FROM daily WHERE kind = '${kind}' ORDER BY name`
    )

  it('adds up the days', async () => {
    await send({
      visit: {
        ...visit,
        isTranslated: true,
        from: 'discord.com',
        steps: ['data', 'run'],
        runs: {
          kqm: {
            started: 3,
            done: 2,
            failed: { memory: 1 },
            seconds: [10, 20.4],
          },
        },
      },
      problems: [{ ...problem, times: 3 }],
    })
    await send({
      visit: {
        ...visit,
        id: 'b'.repeat(24),
        lang: 'en',
        hadData: true,
        firsts: ['day'],
        seconds: 60,
        pages: { home: [4, 60] },
        uses: { 'team-new': 2, undo: 1 },
        runs: { kqm: { started: 1, stopped: 1 } },
      },
    })
    await night('2026-12-29T00:17:00Z')
    expect(totals('visit')).toEqual([
      { name: '', visits: 2, times: 2, seconds: 100 },
    ])
    expect(totals('data')).toEqual([
      { name: 'none', visits: 1, times: 1, seconds: 40 },
      { name: 'some', visits: 1, times: 1, seconds: 60 },
    ])
    expect(totals('first').map(({ name, visits }) => [name, visits])).toEqual([
      ['day', 2],
      ['ever', 1],
      ['month', 1],
      ['week', 1],
    ])
    expect(totals('step').map(({ name }) => name)).toEqual(['data', 'run'])
    expect(totals('page')).toEqual([
      { name: 'home', visits: 2, times: 5, seconds: 70 },
      { name: 'team-kqm', visits: 1, times: 2, seconds: 30 },
    ])
    expect(totals('use')).toEqual([
      { name: 'team-new', visits: 2, times: 3, seconds: 0 },
      { name: 'undo', visits: 1, times: 1, seconds: 0 },
    ])
    expect(totals('run')).toEqual([
      { name: 'kqm', visits: 2, times: 4, seconds: 0 },
    ])
    expect(totals('run done')).toEqual([
      { name: 'kqm', visits: 1, times: 2, seconds: 30 },
    ])
    expect(totals('run stopped')).toEqual([
      { name: 'kqm', visits: 1, times: 1, seconds: 0 },
    ])
    expect(totals('run failed')).toEqual([
      { name: 'kqm memory', visits: 1, times: 1, seconds: 0 },
    ])
    expect(totals('lang').map(({ name }) => name)).toEqual(['en', 'fr'])
    expect(totals('translated')).toEqual([
      { name: 'fr', visits: 1, times: 1, seconds: 0 },
    ])
    expect(totals('source')).toEqual([
      { name: '', visits: 1, times: 1, seconds: 60 },
      { name: 'discord.com', visits: 1, times: 1, seconds: 40 },
    ])
    for (const [kind, name] of [
      ['shown', 'en'],
      ['country', 'IN'],
      ['device', 'desktop'],
      ['browser', 'Chrome 159'],
      ['os', 'Windows'],
      ['version', '1.131.0'],
    ])
      expect([kind, totals(kind)]).toEqual([
        kind,
        [{ name, visits: 2, times: 2, seconds: 100 }],
      ])
    expect(totals('problem')).toEqual([
      { name: 'logged', visits: 1, times: 3, seconds: 0 },
    ])
    expect(totals('ran').map(({ visits }) => visits)).toEqual([2])
    expect(totals('broke')).toEqual([])
  })

  it('counts the visits that broke for the player once', async () => {
    await send({
      visit,
      problems: [
        { ...problem, kind: 'died' },
        { ...problem, kind: 'crash', message: 'Error: Lost', times: 2 },
        { ...problem, kind: 'error', message: 'Error: Seen by nobody' },
      ],
    })
    await night('2026-12-29T00:17:00Z')
    expect(totals('broke')).toEqual([
      { name: '', visits: 1, times: 3, seconds: 0 },
    ])
  })

  it('counts a visit once however often it adds up, with what came later', async () => {
    await send({ visit })
    await night('2026-12-29T00:17:00Z')
    await send({ visit: { ...visit, n: 9, seconds: 500 } })
    await night('2026-12-30T00:17:00Z')
    await night('2026-12-30T00:17:00Z')
    expect(totals('visit')).toEqual([
      { name: '', visits: 1, times: 1, seconds: 500 },
    ])
  })

  it('forgets visits and errors after 90 days; the totals stay', async () => {
    await send({ visit, problems: [problem] })
    await night('2026-12-29T00:17:00Z')
    await night('2027-03-28T00:17:00Z')
    expect(rows('SELECT id FROM visit')).toHaveLength(1)
    await night('2027-03-29T00:17:00Z')
    for (const table of ['visit', 'problem', 'problem_visit'])
      expect(rows(`SELECT * FROM ${table}`)).toEqual([])
    expect(totals('visit')).toHaveLength(1)
    expect(totals('problem')).toHaveLength(1)
  })
})

describe('takes what the MCP server tells', () => {
  const session = {
    id: 'abcdef0123456789abcdef09',
    n: 1,
    version: '2.9.0',
    app: 'Claude Code',
    os: 'macOS',
    tools: {
      simulate_team: {
        started: 3,
        done: 2,
        failed: { asked: 1, memory: 4 },
        seconds: [0.4, 1.26],
      },
      steal_team: { started: 1 },
    },
  }
  const program = { Origin: '', 'User-Agent': 'stellar-optimizer/2.9.0' }
  const told = (body: unknown, headers: Record<string, string> = program) => {
    const { Origin, ...rest } = headers
    const request = new Request('https://stellaroptimizer.com/api/usage', {
      method: 'POST',
      headers: { ...rest, ...(Origin && { Origin }) },
      body: JSON.stringify(body),
    })
    Object.assign(request, { cf: { country: 'IN' } })
    return worker.fetch(request, { DB: database.db })
  }

  it('keeps its tools, app and system, and not the country', async () => {
    expect((await told({ session })).status).toBe(204)
    const [row] = rows('SELECT * FROM visit')
    expect(row).toMatchObject({
      ...{ site: 'mcp', version: '2.9.0', browser: 'Claude Code' },
      ...{ os: 'macOS', country: '', lang: '', device: '', pages: '{}' },
    })
    expect(JSON.parse(String(row!['runs']))).toEqual({
      simulate_team: {
        started: 3,
        done: 2,
        failed: { asked: 1 },
        seconds: [0.4, 1.3],
      },
    })
    await told({
      session: { ...session, n: 2, tools: { get_guide: { started: 1 } } },
    })
    expect(rows('SELECT n, runs FROM visit')).toEqual([
      { n: 2, runs: '{"get_guide":{"started":1}}' },
    ])
  })

  it('keeps what it is the first session of, and whether in a container', async () => {
    const firsts = ['day', 'ever', 'name']
    await told({ session: { ...session, host: 'sandbox', firsts } })
    await told({
      session: { ...session, id: 'ab0123456789ab0123456789', host: 'Mine' },
    })
    expect(rows('SELECT device, firsts FROM visit ORDER BY firsts')).toEqual([
      { device: 'sandbox', firsts: '["day","ever"]' },
      { device: '', firsts: '[]' },
    ])
  })

  it('keeps of a fault its kind and place, whatever is sent', async () => {
    const faults = [
      {
        ...{ tool: 'simulate_team', error: 'TypeError', times: 2 },
        places: ['engine.mjs:1:20', '/Users/somebody/x.mjs:1:2', 'a.mjs:3:4'],
      },
      { tool: 'steal_team', error: 'TypeError', places: [], times: 1 },
      { tool: 'get_guide', error: 'my name is …', places: [], times: 1 },
    ]
    await told({ session, faults })
    expect(
      rows('SELECT message, stack, version FROM problem ORDER BY message')
    ).toEqual([
      { message: 'Error in get_guide', stack: '', version: '2.9.0' },
      {
        message: 'TypeError in simulate_team',
        stack: 'at engine.mjs:1:20\nat a.mjs:3:4',
        version: '2.9.0',
      },
    ])
  })

  it('takes nothing else from there, and no session from a page', async () => {
    expect((await told({ visit })).status).toBe(400)
    expect((await told({ session: { ...session, id: 'me' } })).status).toBe(400)
    expect((await told({ session }, { 'User-Agent': 'node' })).status).toBe(403)
    expect((await send({ session })).status).toBe(400)
    await told({ session: { ...session, app: '<b>x</b>', os: 'Mine' } })
    expect(rows('SELECT browser, os FROM visit')).toEqual([
      { browser: 'Other', os: 'Other' },
    ])
  })
})
