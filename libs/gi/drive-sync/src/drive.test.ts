import { Drive } from './drive'
import type { NewRunFile } from './runFiles'
import type { DriveFile, NewVersion, Version } from './versions'
import './testKit'

const fetched = vi.fn<typeof fetch>()
const tokens = vi.fn(async (isStale?: boolean) => (isStale ? 'new' : 'old'))
const drive = new Drive(tokens)
beforeEach(() => {
  fetched.mockReset()
  tokens.mockClear()
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => vi.unstubAllGlobals())

const version: NewVersion = {
  id: '0iov32aaaa',
  slot: 1,
  has: [],
  name: 'Main',
  counts: { characters: 1, artifacts: 2, weapons: 3, teams: 4 },
  lastEdit: 5,
  dbVersion: 26,
  site: '2.1.0',
  device: 'Chrome, Windows',
  isInUse: true,
  isAside: false,
}
const file = (size: number) =>
  ({ ...version, file: 'file', at: 0, size }) as Version
const content = new Uint8Array(50).fill(7).buffer
/** An answer that breaks off after `length` of its bytes */
const cutOff = (length: number) =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(length))
        controller.error(new TypeError('network error'))
      },
    })
  )
const problemOf = async (asked: Promise<unknown>) =>
  asked.then(
    () => 'none',
    (e) => e.problem ?? String(e)
  )

it('reads a file', async () => {
  fetched.mockResolvedValue(new Response(content))
  expect((await drive.read(file(50))).byteLength).toBe(50)
})

it('has no connection where an answer breaks off, or only a part came', async () => {
  fetched.mockImplementation(async () => cutOff(20))
  expect(await problemOf(drive.read(file(50)))).toBe('offline')
  expect(await problemOf(drive.versions())).toBe('offline')
  fetched.mockResolvedValue(new Response(content))
  expect(await problemOf(drive.read(file(70)))).toBe('offline')
})

it.each([
  [401, '', 'signin'],
  [403, '{"reason":"insufficientPermissions"}', 'signin'],
  [403, '{"reason":"storageQuotaExceeded"}', 'full'],
  [403, '{"reason":"userRateLimitExceeded"}', 'busy'],
  [403, '{"reason":"somethingElse"}', 'other'],
  [404, '', 'missing'],
  [429, '', 'busy'],
  [500, '', 'busy'],
  [503, '', 'busy'],
  [400, '', 'other'],
])('says what a refusal is: %i %s', async (status, body, problem) => {
  fetched.mockImplementation(async () => new Response(body, { status }))
  expect(await problemOf(drive.versions())).toBe(problem)
})

it('asks once more with a new token where the old one was refused', async () => {
  fetched.mockImplementation(async (_, init) =>
    new Headers(init?.headers).get('Authorization') === 'Bearer new'
      ? Response.json({ files: [] })
      : new Response(null, { status: 401 })
  )
  expect(await drive.versions()).toEqual([])
  expect(tokens.mock.calls).toEqual([[false], [true]])
})

it('gives a large file more time', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  fetched.mockImplementation(async () => new Response(content))
  await drive.read(file(50))
  await problemOf(drive.read(file(2_000_000)))
  const [small, large] = timeout.mock.calls.map(([ms]) => ms)
  expect(small).toBeLessThan(61_000)
  expect(large).toBeGreaterThan(150_000)
  timeout.mockRestore()
})

describe('news', () => {
  const lists = (...ids: string[]) =>
    fetched.mockImplementation(async () =>
      Response.json({
        files: ids.map((id) => ({
          id,
          createdTime: '2026-12-30T08:00:00Z',
          size: '1',
        })),
      })
    )

  it('are files that were not there at the last look at all of them', async () => {
    lists('a', 'b')
    await drive.versions()
    expect(await drive.hasNews()).toBe(false)
    const url = new URL(String(fetched.mock.lastCall![0]))
    expect(Object.fromEntries(url.searchParams)).toEqual({
      spaces: 'appDataFolder',
      orderBy: 'modifiedTime desc',
      pageSize: '5',
      fields: 'files(id)',
    })
    lists('c', 'b')
    expect(await drive.hasNews()).toBe(true)
    expect(await drive.hasNews()).toBe(true)
    await drive.versions()
    expect(await drive.hasNews()).toBe(false)
  })

  it('are none that were saved from here', async () => {
    lists('a')
    await drive.versions()
    fetched.mockImplementation(async (_, init) => {
      const body = await (init!.body as Blob).text()
      const { appProperties } = JSON.parse(
        body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)
      )
      return Response.json({
        id: 'own',
        createdTime: '2026-12-30T08:00:00Z',
        size: '50',
        appProperties,
      })
    })
    await drive.save(version, content)
    lists('own', 'a')
    expect(await drive.hasNews()).toBe(false)
  })

  it('are all of them gone, once', async () => {
    lists('a')
    await drive.versions()
    lists()
    expect(await drive.hasNews()).toBe(true)
    await drive.versions()
    expect(await drive.hasNews()).toBe(false)
  })
})

describe('a file saved', () => {
  /** What Drive says it has: `size` bytes */
  const saves = (size: number) =>
    fetched.mockImplementation(async (_, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      const body = await (init!.body as Blob).text()
      const { appProperties } = JSON.parse(
        body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)
      )
      return Response.json({
        id: 'file',
        createdTime: '2026-12-30T08:00:00Z',
        size: String(size),
        appProperties,
      })
    })

  it('comes back as it was described', async () => {
    saves(50)
    expect(await drive.save(version, content)).toMatchObject({
      ...version,
      file: 'file',
      size: 50,
    })
  })

  it('is removed again where Drive did not get all of it', async () => {
    saves(20)
    await expect(drive.save(version, content)).rejects.toThrow('whole')
    expect(fetched.mock.lastCall?.[1]?.method).toBe('DELETE')
  })
})

describe('results', () => {
  const run: NewRunFile = {
    slot: 2,
    kind: 'kqm',
    team: 'team_1',
    members: ['HuTao', 'Xingqiu'],
    at: 5,
    site: '2.3.0',
    dbVersion: 26,
  }
  /** What Drive has, in the order it was saved, and how many of the last ones it does not list yet */
  let files: DriveFile[]
  let late: number
  beforeEach(() => {
    files = []
    late = 0
    fetched.mockImplementation(async (url, init) => {
      if (init?.method === 'DELETE') {
        files = files.filter(({ id }) => !String(url).endsWith(id))
        return new Response(null, { status: 204 })
      }
      if (init?.method !== 'POST')
        return Response.json({ files: files.slice(0, files.length - late) })
      const body = await (init.body as Blob).text()
      const file = {
        ...JSON.parse(body.slice(body.indexOf('{'), body.indexOf('}}') + 2)),
        id: `file${files.length}`,
        createdTime: '2026-12-30T08:00:00Z',
        size: '50',
      }
      files.push(file)
      return Response.json(file)
    })
  })
  afterEach(() => vi.useRealTimers())

  it('come back as they were saved, and are no versions of a database', async () => {
    const drive = new Drive(tokens)
    await drive.save(version, content)
    await drive.saveRun(run, content)
    expect(await drive.versions()).toHaveLength(1)
    const savedAt = Date.parse('2026-12-30T08:00:00Z')
    const saved = { ...run, file: 'file1', savedAt, size: 50 }
    expect(drive.runs()).toEqual([saved])
    expect(await drive.hasNews()).toBe(false)
    const other = new Drive(tokens)
    await other.versions()
    expect(other.runs()).toEqual([saved])
  })

  it('are known once saved, though Drive lists them a little late', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const drive = new Drive(tokens)
    await drive.save(version, content)
    await drive.saveRun(run, content)
    const ids = () => drive.runs().map(({ file }) => file)
    expect(ids()).toEqual(['file1'])
    late = 1
    await drive.versions()
    expect(ids()).toEqual(['file1'])
    late = 0
    await drive.versions()
    expect(ids()).toEqual(['file1'])
    // (not listed a while later: another device removed it)
    late = 1
    await drive.versions()
    expect(ids()).toEqual(['file1'])
    expect(drive.listedRuns()).toEqual([])
    vi.advanceTimersByTime(2 * 60_000)
    expect(ids()).toEqual([])
  })

  it('are forgotten once all is gone from Drive', async () => {
    const drive = new Drive(tokens)
    await drive.save(version, content)
    await drive.saveRun(run, content)
    files = []
    await drive.versions()
    expect(drive.runs()).toEqual([])
  })

  it('are forgotten once removed, also where another device was first', async () => {
    const drive = new Drive(tokens)
    await drive.versions()
    await drive.saveRun(run, content)
    await drive.saveRun({ ...run, kind: 'teamOpt' }, content)
    const [first, second] = drive.runs()
    await drive.remove(first)
    expect(drive.runs()).toEqual([second])
    fetched.mockResolvedValue(new Response(null, { status: 404 }))
    await drive.remove(second)
    expect(drive.runs()).toEqual([])
  })
})

it('takes a file that is gone for removed', async () => {
  fetched.mockImplementation(async () => new Response(null, { status: 404 }))
  await drive.remove(file(50))
  expect(await drive.has('file')).toBe(false)
  fetched.mockImplementation(async () => new Response(null, { status: 500 }))
  expect(await problemOf(drive.remove(file(50)))).toBe('busy')
  expect(await problemOf(drive.has('file'))).toBe('busy')
})
