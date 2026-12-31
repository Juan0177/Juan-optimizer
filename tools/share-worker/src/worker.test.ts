import { deflateRawSync } from 'node:zlib'
import worker from './index'
import { openTestDb } from './testDb'

const RELEASED = 'https://stellaroptimizer.com'
const BETA = 'https://gi-beta73.github.io'
const DAY = 24 * 60 * 60_000
const NOW = Date.UTC(2027, 0, 5, 12)

const packed = (value: unknown) =>
  `z.${deflateRawSync(JSON.stringify(value)).toString('base64url')}`
const team = (name = 'Hyperbloom', members = ['Nahida', 'KukiShinobu']) => ({
  name,
  members: members.map((character) => ({ character })),
  reference: { dps: 61_234.4 },
})
const linkOf = (...teams: unknown[]) => ({
  format: 'stellar-team',
  version: 1,
  teams,
})

let test: ReturnType<typeof openTestDb>
let allowed = true
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  test = openTestDb()
  allowed = true
})
afterEach(() => {
  test.close()
  vi.useRealTimers()
})

async function ask(path: string, init: RequestInit = {}) {
  const works: Promise<unknown>[] = []
  const res = await worker.fetch(
    new Request(`https://stellaroptimizer.com${path}`, init),
    {
      DB: test.db,
      LIMITER: { limit: async () => ({ success: allowed }) },
    },
    { waitUntil: (work) => void works.push(work) }
  )
  await Promise.all(works)
  return res
}
const share = (body: string, origin = RELEASED) =>
  ask('/api/share', { method: 'POST', body, headers: { Origin: origin } })
const shared = async (body: string, origin?: string) => {
  const res = await share(body, origin)
  expect(res.status).toBe(200)
  return (await res.json()) as { id: string; url: string }
}

describe('sharing a team', () => {
  it('gives a short link, and the same data back', async () => {
    const data = packed(linkOf(team()))
    const { id, url } = await shared(data)
    expect(id).toMatch(/^[1-9A-HJ-NP-Za-km-z]{7}$/)
    expect(url).toBe(`${RELEASED}/t/${id}`)
    const res = await ask(`/api/share/${id}`)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(data)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
  })

  it('gives the same team the same link, another team another', async () => {
    const first = await shared(packed(linkOf(team())))
    expect(await shared(packed(linkOf(team())))).toEqual(first)
    expect((await shared(packed(linkOf(team('Aggravate'))))).id).not.toBe(
      first.id
    )
    expect(test.rows('SELECT id FROM team')).toHaveLength(2)
  })

  it('makes a longer id when a team has that one already', async () => {
    const data = packed(linkOf(team()))
    const { id } = await shared(data)
    test.run("UPDATE team SET hash = 'another', data = 'z.AA'")
    const next = await shared(data)
    expect(next.id).toHaveLength(8)
    expect(next.id.startsWith(id)).toBe(true)
    expect(await shared(data)).toEqual(next)
  })

  it.each([
    [BETA, `${BETA}/#/t/`],
    ['http://localhost:4200', 'http://localhost:4200/#/t/'],
    ['https://some-tool.test', `${RELEASED}/t/`],
  ])('leads back to the site it was shared on: %s', async (origin, start) => {
    const { id, url } = await shared(packed(linkOf(team())), origin)
    expect(url).toBe(start + id)
  })

  it('keeps the results that come with a team', async () => {
    const data = `${packed(linkOf(team()))}~${packed({ run: 1 })}`
    const { id } = await shared(data)
    expect(await (await ask(`/api/share/${id}`)).text()).toBe(data)
  })

  it.each([
    ['nothing', ''],
    ['another text', 'hello'],
    ['another kind', packed(linkOf(team())).replace('z.', 'x.')],
    ['damaged data', 'z.AAAA'],
    ['another JSON', packed({ format: 'GOOD' })],
    ['no team', packed(linkOf())],
    ['no members', packed(linkOf({ name: 'Empty', members: [] }))],
    ['five members', packed(linkOf(team('', Array(5).fill('Nahida'))))],
    ['a member that is no name', packed(linkOf(team('', ['<script>'])))],
    ['a second team without members', packed(linkOf(team(), { name: 'B' }))],
    ['something after it', `${packed(linkOf(team()))}~hello`],
  ])('refuses %s', async (_, body) => {
    const res = await share(body)
    expect(res.status).toBe(400)
    expect(test.rows('SELECT id FROM team')).toHaveLength(0)
  })

  it('refuses what is too long, packed or not', async () => {
    expect((await share(`z.${'A'.repeat(200_000)}`)).status).toBe(413)
    const huge = packed(linkOf({ ...team(), description: ' '.repeat(2e6) }))
    expect(huge.length).toBeLessThan(10_000)
    expect((await share(huge)).status).toBe(400)
  })

  it('refuses one who makes many', async () => {
    allowed = false
    expect((await share(packed(linkOf(team())))).status).toBe(429)
  })

  it('stops for the day once a lot was added', async () => {
    const first = packed(linkOf(team('First')))
    await shared(first)
    test.run('UPDATE day SET size = 40000000')
    const next = packed(linkOf(team('Next')))
    expect((await share(next)).status).toBe(503)
    // (a team that has its link keeps it)
    await shared(first)
    vi.setSystemTime(NOW + DAY)
    await shared(next)
  })

  it('stops when the database is full', async () => {
    test.filled.size = 480_000_000
    expect((await share(packed(linkOf(team())))).status).toBe(503)
  })
})

describe('teams nobody opens', () => {
  const at = async (days: number, name: string) => {
    vi.setSystemTime(NOW + days * DAY)
    return (await shared(packed(linkOf(team(name))))).id
  }

  it('go after a year, those opened meanwhile stay', async () => {
    const unused = await at(0, 'Unused')
    const used = await at(0, 'Used')
    vi.setSystemTime(NOW + 200 * DAY)
    await ask(`/api/share/${used}`)
    await at(365, 'A year later')
    expect((await ask(`/t/${unused}`)).status).toBe(200)
    expect(test.rows('SELECT id FROM team')).toHaveLength(3)
    await at(366, 'The next day')
    expect((await ask(`/api/share/${unused}`)).status).toBe(404)
    expect((await ask(`/api/share/${used}`)).status).toBe(200)
  })

  it('go sooner when the database is nearly full', async () => {
    const old = await at(0, 'Old')
    const recent = await at(50, 'Recent')
    test.filled.size = 420_000_000
    await at(100, 'New')
    expect((await ask(`/api/share/${old}`)).status).toBe(404)
    expect((await ask(`/api/share/${recent}`)).status).toBe(200)
  })

  it('are noted as opened at most once a week', async () => {
    const id = await at(0, 'Team')
    const opened = () => test.rows('SELECT opened - made AS days FROM team')
    vi.setSystemTime(NOW + 6 * DAY)
    await ask(`/api/share/${id}`)
    expect(opened()).toEqual([{ days: 0 }])
    vi.setSystemTime(NOW + 7 * DAY)
    await ask(`/api/share/${id}`)
    expect(opened()).toEqual([{ days: 7 }])
  })
})

describe('the short link’s page', () => {
  const page = async (id: string) => (await ask(`/t/${id}`)).text()

  it('says what the team is and leads on to it', async () => {
    const { id } = await shared(packed(linkOf(team())))
    const text = await page(id)
    expect(text).toContain('og:title" content="Hyperbloom"')
    expect(text).toContain(
      'og:description" content="Nahida, Kuki Shinobu · 61,234 DPS"'
    )
    expect(text).toContain(`location.replace('/#/t/${id}')`)
  })

  it('puts nothing of the team into the page as code', async () => {
    const { id } = await shared(
      packed(linkOf(team('"><script>alert(1)</script>')))
    )
    const text = await page(id)
    expect(text).not.toContain('<script>alert')
    expect(text).toContain('&#60;script&#62;alert(1)')
  })

  it('names the members of a team without a name', async () => {
    const { id } = await shared(packed(linkOf({ ...team(''), reference: 1 })))
    const text = await page(id)
    expect(text).toContain('og:title" content="Nahida, Kuki Shinobu"')
    expect(text).toContain('og:description" content=""')
  })

  it.each([
    BETA,
    'https://some-tool.test',
  ])('says nothing of a team shared on %s', async (origin) => {
    const { id } = await shared(packed(linkOf(team())), origin)
    const text = await page(id)
    expect(text).not.toContain('Hyperbloom')
    expect(text).not.toContain('Nahida')
    expect(text).toContain(`location.replace('/#/t/${id}')`)
  })

  it('leads on when the team is gone too, and home for what is no link', async () => {
    expect(await page('abcdefg')).toContain("location.replace('/#/t/abcdefg')")
    const res = await ask("/t/x');alert(1)//")
    expect(res.status).toBe(404)
    const home = await ask('/t/0OIl')
    expect(home.status).toBe(302)
    expect(home.headers.get('Location')).toBe('/')
  })
})

describe('other requests', () => {
  it('finds nothing for an unknown id', async () => {
    expect((await ask('/api/share/abcdefg')).status).toBe(404)
    expect((await ask('/api/share/..')).status).toBe(404)
  })
  it('answers only what it knows', async () => {
    expect((await ask('/api/other')).status).toBe(404)
    expect((await ask('/api/share')).status).toBe(405)
    expect((await ask('/api/share/abcdefg', { method: 'PUT' })).status).toBe(
      405
    )
    expect((await ask('/api/share', { method: 'OPTIONS' })).status).toBe(204)
  })
})
