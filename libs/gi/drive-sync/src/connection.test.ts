import type { Auth, SlotNotes } from './store'
import './testKit'

/*
 * The connection as pages make and end it, with a stand-in for the sign-in's Worker and for Drive. A
 * page is a new copy of the modules; the data (`localStorage`) and what the sync keeps stay.
 */

const kept = vi.hoisted(() => new Map<string, unknown>())
/** So many more readings of it fail */
const failures = vi.hoisted(() => ({ left: 0 }))
/** What the pages counted (`gi/usage`), without the sync being on */
const counted = vi.hoisted((): string[] => [])
vi.mock('@genshin-optimizer/gi/usage', () => ({
  countUse: (name: string) => name === 'drive-on' || counted.push(name),
}))
vi.mock('./store', () => ({
  kept: {
    get: async (key: string) => {
      if (failures.left && failures.left--)
        throw new Error('The sync data would not open')
      return structuredClone(kept.get(key))
    },
    set: async (key: string, value: unknown) =>
      void kept.set(key, structuredClone(value)),
    remove: async (...keys: string[]) => {
      for (const key of keys) kept.delete(key)
    },
    clear: async () => kept.clear(),
  },
}))
vi.mock('./possible', () => ({ isPossible: () => true }))
vi.mock('./inUse', () => ({
  followInput: () => () => {},
  isFree: () => true,
  isRunElsewhere: async () => false,
  wasUsed: () => true,
}))
vi.mock('@genshin-optimizer/gi/ui', () => ({
  currentRelease: { version: '2.1.0' },
}))

class Channel {
  static open: Channel[] = []
  onmessage: (() => void) | undefined
  constructor() {
    Channel.open.push(this)
  }
  postMessage() {
    for (const other of Channel.open) if (other !== this) other.onmessage?.()
  }
}

/** The round that goes on, or the last of those waiting for it: one at a time, in all pages */
let held: Promise<unknown> | undefined
function lock<T>(
  _: string,
  { ifAvailable }: LockOptions,
  act: (lock: object | null) => Promise<T>
): Promise<T> {
  if (ifAvailable && held) return act(null)
  const result = Promise.resolve(held).then(() => act({}))
  const ended = result
    .catch(() => undefined)
    .then(() => {
      if (held === ended) held = undefined
    })
  held = ended
  return result
}

/** Each account's files; a grant or token is the account's name */
let drives: Map<string, Map<string, { file: object; content: Uint8Array }>>
let isSignInOver: boolean
const files = (account = 'ayaka') => {
  if (!drives.has(account)) drives.set(account, new Map())
  return drives.get(account)!
}
async function answer(url: string, init: RequestInit = {}) {
  const { pathname, searchParams } = new URL(url)
  if (pathname === '/api/drive/token') {
    const { grant } = JSON.parse(init.body as string) as Auth
    return isSignInOver
      ? new Response(null, { status: 401 })
      : Response.json({ token: grant, expiresIn: 3600 })
  }
  const account = (init.headers as Record<string, string>)[
    'Authorization'
  ].slice('Bearer '.length)
  const drive = files(account)
  if (pathname.endsWith('/about'))
    return Response.json({
      user: { permissionId: account, emailAddress: `${account}@example.com` },
    })
  if (init.method === 'POST') {
    const body = new Uint8Array(await (init.body as Blob).arrayBuffer())
    const text = Buffer.from(body).toString('latin1')
    const [head, start] = [text.indexOf('{'), text.indexOf('gzip\r\n\r\n') + 8]
    const metadata = JSON.parse(text.slice(head, text.indexOf('\r\n', head)))
    const content = body.slice(start, text.lastIndexOf('\r\n--'))
    const id = `file${files(account).size}-${metadata.name}`
    const file = {
      id,
      createdTime: new Date().toISOString(),
      size: String(content.length),
      appProperties: metadata.appProperties,
    }
    drive.set(id, { file, content })
    return Response.json(file)
  }
  const id = pathname.split('/files/')[1]
  if (init.method === 'DELETE') {
    drive.delete(id)
    return new Response(null, { status: 204 })
  }
  if (searchParams.get('alt') === 'media')
    return new Response(drive.get(id)?.content.slice())
  return Response.json({ files: [...drive.values()].map(({ file }) => file) })
}

const artifact = (level: number) =>
  JSON.stringify({
    setKey: 'GladiatorsFinale',
    rarity: 5,
    level,
    slotKey: 'flower',
    mainStatKey: 'hp',
    substats: [],
    location: '',
    lock: false,
  })
const artifacts = () =>
  Object.keys(localStorage).filter((key) => key.startsWith('artifact_'))

async function page(query = '') {
  vi.resetModules()
  window.history.replaceState(null, '', `/#/setting${query}`)
  const { readSignInAnswer } = await import('./answer.js')
  readSignInAnswer()
  const [connection, { getShown }] = await Promise.all([
    import('./connection.js'),
    import('./shown.js'),
  ])
  return { ...connection, getShown }
}
/** A page as Google's sends the player back to it, on the device that asked for the sign-in */
async function signIn(account = 'ayaka') {
  kept.set('pending', { key: 'key', at: Date.now() })
  const opened = await page(`?drive=${account}`)
  await opened.begin()
  return opened
}

beforeEach(() => {
  localStorage.clear()
  kept.clear()
  counted.length = 0
  Channel.open = []
  drives = new Map()
  isSignInOver = false
  vi.stubGlobal('fetch', vi.fn(answer))
  vi.stubGlobal('BroadcastChannel', Channel)
  vi.stubGlobal('navigator', {
    userAgent: 'Chrome/143.0 Windows',
    maxTouchPoints: 0,
    locks: { request: lock },
  })
  localStorage.setItem('artifact_1', artifact(4))
  localStorage.setItem('artifact_2', artifact(20))
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  // (a page still connected would go on in the next test)
  failures.left = 0
  kept.clear()
  for (const { onmessage } of Channel.open) onmessage?.()
  await new Promise((done) => setTimeout(done))
  await held
  vi.unstubAllGlobals()
})

it('signs in, whichever part of the page starts the sync first', async () => {
  kept.set('pending', { key: 'key', at: Date.now() })
  const { begin, getShown } = await page('?drive=ayaka')
  await Promise.all([begin(), begin()])
  expect(getShown()).toMatchObject({
    account: { id: 'ayaka', email: 'ayaka@example.com' },
    isConnecting: false,
    questions: [],
  })
  expect(getShown().problem).toBeUndefined()
  expect(files().size).toBe(1)
  expect(kept.has('pending')).toBe(false)
})

it('goes on with the connection there is on a page opened later', async () => {
  await signIn()
  const { begin, getShown } = await page()
  await begin()
  expect(getShown().account?.id).toBe('ayaka')
})

it('goes on by itself once what it keeps opens, where it did not at first', async () => {
  await signIn()
  const { begin, getShown } = await page()
  const logged = vi.spyOn(console, 'error').mockReturnValue()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  // (it reads two things: they fail at the start, and once more)
  failures.left = 4
  await begin()
  for (const [wait, account] of [
    [2000, undefined],
    [3900, undefined],
    [100, 'ayaka'],
  ] as const) {
    await vi.advanceTimersByTimeAsync(wait)
    expect(getShown().account?.id).toBe(account)
  }
  expect(logged).toHaveBeenCalledTimes(1)
})

it('takes no sign-in that was not asked for here', async () => {
  const { begin, getShown } = await page('?drive=ayaka')
  await begin()
  expect(getShown()).toMatchObject({ signInProblem: 'failed' })
  expect(getShown().account).toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  'denied',
  'scope',
  'expired',
])('says why Google’s page did not connect: %s', async (problem) => {
  const { begin, getShown } = await page(`?drive-error=${problem}`)
  await Promise.all([begin(), begin()])
  expect(getShown().signInProblem).toBe(problem)
})

it('ends the sync here and in the other tabs, with the data left here and in Drive', async () => {
  const other = await signIn()
  const { begin, disconnect, getShown } = await page()
  await begin()
  await disconnect()
  await vi.waitFor(() => expect(other.getShown().account).toBeUndefined())
  expect(getShown().account).toBeUndefined()
  expect(kept.size).toBe(0)
  expect(Object.keys(localStorage).filter((k) => /driveSync/.test(k))).toEqual(
    []
  )
  expect(files().size).toBe(1)
  expect(artifacts()).toHaveLength(2)
})

it('brings back what was deleted here while the sync was off', async () => {
  await (await signIn()).disconnect()
  localStorage.removeItem('artifact_1')
  const { getShown, choose } = await signIn()
  // (nothing is known of the two databases: they are asked about, never made less by themselves)
  expect(getShown().questions).toHaveLength(1)
  expect(await choose(new Map([[1, 'drive']]))).toBe(true)
  expect(artifacts()).toHaveLength(2)
})

it('keeps the databases of two accounts apart', async () => {
  await (await signIn()).disconnect()
  localStorage.removeItem('artifact_1')
  const { getShown } = await signIn('zhongli')
  expect(getShown().account?.id).toBe('zhongli')
  expect(files('zhongli').size).toBe(1)
  expect(files('ayaka').size).toBe(1)
  expect(artifacts()).toHaveLength(1)
})

it('asks for the sign-in once it no longer holds, and goes on after it', async () => {
  await signIn()
  isSignInOver = true
  const auth = kept.get('auth') as Auth
  kept.set('auth', { ...auth, until: 0 })
  const { begin, getShown, syncNow } = await page()
  await begin()
  // (its own first round may have found out already)
  if (!getShown().problem) await syncNow()
  await vi.waitFor(() => expect(getShown().problem).toBe('signin'))
  expect(getShown().account?.id).toBe('ayaka')
  localStorage.setItem('artifact_3', artifact(8))
  isSignInOver = false
  const again = await signIn()
  expect(again.getShown()).toMatchObject({ questions: [] })
  expect(again.getShown().problem).toBeUndefined()
  expect(files().size).toBe(2)
  expect((kept.get('slot1') as SlotNotes).state?.has).toHaveLength(1)
})

it('deletes the copy in Drive, and nothing here', async () => {
  const { deleteCopy, getShown } = await signIn()
  await deleteCopy()
  expect(files().size).toBe(0)
  expect(getShown().account).toBeUndefined()
  expect(kept.size).toBe(0)
  expect(artifacts()).toHaveLength(2)
})

it('stays connected when the copy could not be deleted', async () => {
  const { deleteCopy, getShown } = await signIn()
  vi.mocked(fetch).mockRejectedValue(new TypeError('No connection'))
  await expect(deleteCopy()).rejects.toThrow('No connection')
  expect(getShown().account?.id).toBe('ayaka')
  expect(files().size).toBe(1)
})

it('goes back to an earlier version, which is no other device’s news', async () => {
  const { syncNow, earlierVersions, goBackTo, getShown } = await signIn()
  localStorage.setItem('artifact_3', artifact(8))
  await syncNow()
  const versions = await earlierVersions()
  expect(versions.map(({ counts }) => counts.artifacts)).toEqual([3, 2])
  expect(versions.every(({ isOwn }) => isOwn)).toBe(true)
  await goBackTo(versions[1])
  expect(artifacts()).toHaveLength(2)
  expect(getShown().news).toBeUndefined()
  expect(getShown().problem).toBeUndefined()
  // (what there was is an earlier version now)
  const [now, before] = await earlierVersions()
  expect(now.replaces).toBe('most')
  await goBackTo(before)
  expect(artifacts()).toHaveLength(3)
})

it('changes nothing where what is here could not be saved first', async () => {
  const { earlierVersions, goBackTo } = await signIn()
  const [version] = await earlierVersions()
  localStorage.setItem('artifact_3', artifact(8))
  vi.mocked(fetch).mockRejectedValue(new TypeError('No connection'))
  await expect(goBackTo(version)).rejects.toThrow('Could not sync first')
  expect(artifacts()).toHaveLength(3)
  expect(files().size).toBe(1)
})

describe('counts', () => {
  it('a sign-in, and what is done with the sync', async () => {
    const { syncNow, earlierVersions, goBackTo, deleteCopy } = await signIn()
    localStorage.setItem('artifact_3', artifact(8))
    await syncNow()
    const [, first] = await earlierVersions()
    await goBackTo(first)
    await deleteCopy()
    expect(counted).toEqual(['drive-connected', 'drive-back', 'drive-delete'])
  })

  it('an answer to which database stays, and the end of the sync here', async () => {
    await (await signIn()).disconnect()
    localStorage.removeItem('artifact_1')
    const { choose } = await signIn()
    await choose(new Map([[1, 'device']]))
    expect(counted).toEqual([
      'drive-connected',
      'drive-disconnect',
      'drive-connected',
      'drive-asked',
      'drive-answered',
    ])
  })

  it('nothing as done that did not work', async () => {
    const { earlierVersions, goBackTo, deleteCopy } = await signIn()
    const [version] = await earlierVersions()
    localStorage.setItem('artifact_3', artifact(8))
    vi.mocked(fetch).mockRejectedValue(new TypeError('No connection'))
    await expect(goBackTo(version)).rejects.toThrow()
    await expect(deleteCopy()).rejects.toThrow()
    expect(counted).toEqual(['drive-connected', 'drive-offline'])
  })
})
