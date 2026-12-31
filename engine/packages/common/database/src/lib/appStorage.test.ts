import {
  announcingBackend,
  followRemoteSaves,
  getAppStorage,
  MOVED_KEY,
  openAppStorage,
  takeInEntries,
} from './appStorage'
import { DBCachedStorage, type KVBatch } from './DBCachedStorage'

/** A tab's storage saving through `announcingBackend`: what it told the other tabs, and wrote */
function tab(failWrites = false) {
  const events: string[] = []
  const writes: KVBatch[] = []
  let storage: DBCachedStorage | undefined
  const backend = announcingBackend(
    {
      write: async (batch) => {
        events.push('write')
        writes.push(batch)
        if (failWrites) throw new Error('not saved')
      },
    },
    {
      announce: () => events.push('announce'),
      share: (batch) =>
        events.push(`share ${batch.entries.map(([key]) => key).join(',')}`),
      stopped: () => !!storage?.stopped,
      quiet: (key) => key === 'extraDatabase_1',
    }
  )
  storage = new DBCachedStorage([['team_1', '{"a":1}']], backend)
  return { storage, events, writes }
}

describe('a tab tells the others as it saves, not as it opens', () => {
  it('tells nothing while it only reads, or sets what is already there', async () => {
    const { storage, events } = tab()
    storage.getString('team_1')
    storage.setString('team_1', '{"a":1}')
    await storage.flush()
    expect(events).toEqual([])
  })

  it('tells the other tabs before each save, and sends them the save once it is saved', async () => {
    const { storage, events, writes } = tab()
    storage.set('team_1', { a: 2 })
    await storage.flush()
    storage.set('team_2', { b: 1 })
    await storage.flush()
    expect(events).toEqual([
      'announce',
      'write',
      'share team_1',
      'announce',
      'write',
      'share team_2',
    ])
    expect(writes.map((w) => w.entries.map(([key]) => key))).toEqual([
      ['team_1'],
      ['team_2'],
    ])
  })

  it('sends nothing for a save that failed', async () => {
    const { storage, events } = tab(true)
    storage.set('team_1', { a: 2 })
    await storage.flush()
    expect(events).toEqual(['announce', 'write'])
  })

  it('saves what it changed when stopped, without telling the tab that stopped it', async () => {
    const { storage, events, writes } = tab()
    storage.set('team_1', { a: 3 })
    await storage.stop()
    storage.set('team_1', { a: 4 })
    await storage.flush()
    expect(events).toEqual(['write'])
    expect(writes).toHaveLength(1)
  })

  it('tells nothing for the active database’s own copy alone, as a tab opens', async () => {
    const { storage, events } = tab()
    storage.setString('extraDatabase_1', 'copy')
    await storage.flush()
    storage.setString('extraDatabase_1', 'newer copy')
    storage.set('team_1', { a: 5 })
    await storage.flush()
    expect(events).toEqual([
      'write',
      'announce',
      'write',
      'share extraDatabase_1,team_1',
    ])
  })
})

describe('another tab’s save, held here', () => {
  it('takes its values and removals, saving nothing again', async () => {
    const { storage, events } = tab()
    expect(
      storage.applyRemote({
        clear: false,
        entries: [
          ['team_1', '{"a":9}'],
          ['team_2', '{"b":2}'],
        ],
      })
    ).toBe(true)
    expect(storage.get('team_1')).toEqual({ a: 9 })
    expect(storage.get('team_2')).toEqual({ b: 2 })
    expect(
      storage.applyRemote({ clear: false, entries: [['team_2', null]] })
    ).toBe(true)
    expect(storage.getString('team_2')).toBeUndefined()
    await storage.flush()
    expect(events).toEqual([])
    expect(storage.unsaved).toBe(false)
  })

  it('changes nothing when it holds the same already', () => {
    const { storage } = tab()
    expect(
      storage.applyRemote({ clear: false, entries: [['team_1', '{"a":1}']] })
    ).toBe(false)
  })

  it('keeps a change of its own not saved yet (saved after, it is the newer)', async () => {
    const { storage, writes } = tab()
    storage.set('team_1', { a: 7 })
    storage.applyRemote({
      clear: false,
      entries: [
        ['team_1', '{"a":8}'],
        ['team_3', '{"c":1}'],
      ],
    })
    expect(storage.get('team_1')).toEqual({ a: 7 })
    expect(storage.get('team_3')).toEqual({ c: 1 })
    await storage.flush()
    expect(writes.at(-1)?.entries).toEqual([['team_1', '{"a":7}']])
  })

  it('a clear there leaves what it had saved, and keeps its own unsaved changes', () => {
    const { storage } = tab()
    storage.setString('team_5', '{"own":true}')
    storage.applyRemote({ clear: true, entries: [['team_9', '{"new":1}']] })
    expect(storage.keys.sort()).toEqual(['team_5', 'team_9'])
  })
})

describe('entries taken in from elsewhere', () => {
  it('are in the storage when the listeners hear of them, all at once', () => {
    const storage = getAppStorage()
    storage.setString('team_1', '{"a":1}')
    storage.setString('team_2', '{"b":1}')
    const heard: unknown[] = []
    const stop = followRemoteSaves((batch, isOwn) =>
      heard.push([
        batch,
        isOwn,
        storage.getString('team_1'),
        storage.getString('team_2'),
      ])
    )
    const entries: KVBatch['entries'] = [
      ['team_1', '{"a":2}'],
      ['team_2', null],
    ]
    takeInEntries(entries)
    stop()
    takeInEntries([['team_1', null]])
    expect(heard).toEqual([
      [{ clear: false, entries }, true, '{"a":2}', undefined],
    ])
    expect(storage.getString('team_1')).toBeUndefined()
  })
})

describe('a database that takes long to open', () => {
  const entries = new Map<string, string>()
  let request: { error?: Error; onerror?: () => void }
  beforeEach(() => {
    vi.useFakeTimers()
    entries.clear()
    request = {}
    vi.stubGlobal('indexedDB', { open: () => request })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  const start = () => {
    const events: string[] = []
    void openAppStorage({
      name: 'test',
      keepLocal: () => false,
      onSlow: ({ message }) => events.push(`slow: ${message}`),
    }).then(
      ({ kind }) => events.push(kind),
      ({ name, message }) => events.push(`${name}: ${message}`)
    )
    return events
  }

  it('is waited for where it holds the data, and the caller is told', async () => {
    entries.set(MOVED_KEY, 'indexeddb')
    const events = start()
    await vi.advanceTimersByTimeAsync(9_000)
    expect(events).toEqual([])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(events).toEqual(['slow: Opening took too long'])
    request.error = new Error('gone')
    for (let tries = 0; tries < 4; tries++) {
      expect(events).toHaveLength(1)
      request.onerror!()
      await vi.advanceTimersByTimeAsync(3_000)
    }
    expect(events[1]).toMatch(/^StorageUnavailableError: .*gone$/)
  })
  it('is done without where it holds none yet', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const events = start()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(events).toEqual(['localStorage'])
  })
  it('is not one that only the device’s sleep kept from it', async () => {
    const events = start()
    vi.setSystemTime(Date.now() + 600_000)
    await vi.advanceTimersToNextTimerAsync()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(events).toEqual([])
  })
})

describe('data the browser can’t read', () => {
  const saved = new Map<string, string>([
    ['dbIndex', '2'],
    ['team_1', '{"a":1}'],
    ['extraDatabase_1', 'other'],
    ['extraDatabase_2', 'own copy'],
    ['run_12', 'result'],
  ])
  const NOT_READABLE = 'could not be read'
  let opens = 0
  let failedOpens = 0
  /** Per key, how many reads of it fail */
  let unreadable: Record<string, number> = {}

  /** A request answered in the next task; an error nobody prevents ends the transaction */
  const answer = (value: () => unknown) => {
    const req: Record<string, unknown> = {}
    setTimeout(() => {
      try {
        req['result'] = value()
      } catch (e) {
        req['error'] = e
        const event = { preventDefault: vi.fn() }
        ;(req['onerror'] as (e: unknown) => void)(event)
        return
      }
      ;(req['onsuccess'] as () => void)()
    }, 0)
    return req
  }
  const read = (key: string) => {
    if (unreadable[key]-- > 0) throw new Error(NOT_READABLE)
    return saved.get(key)
  }
  const store = (name: string) =>
    name === 'meta'
      ? { get: () => answer(() => ({ at: 1, keys: [] })) }
      : {
          get: (key: string) => answer(() => read(key)),
          getAllKeys: () => answer(() => [...saved.keys()]),
          getAll: () => answer(() => [...saved.keys()].map(read)),
        }
  beforeEach(() => {
    vi.useFakeTimers()
    opens = failedOpens = 0
    unreadable = {}
    const local = new Map([[MOVED_KEY, 'indexeddb']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    })
    vi.stubGlobal('indexedDB', {
      open: () =>
        answer(() => {
          if (opens++ < failedOpens) throw new Error('aborted')
          return {
            close: () => undefined,
            transaction: () => ({ objectStore: store }),
          }
        }),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  const start = async (within = 20_000) => {
    let opened: unknown = 'still opening'
    void openAppStorage({
      name: 'test',
      keepLocal: () => false,
      isSpare: (key) => key.startsWith('run_'),
    }).then(
      ({ storage }) => {
        opened = [...saved.keys()].map((key) => storage.getString(key))
      },
      ({ name, message }) => {
        opened = `${name}: ${message}`
      }
    )
    await vi.advanceTimersByTimeAsync(within)
    return opened
  }

  it('is read once it can be, as is a database that opens later', async () => {
    failedOpens = 2
    unreadable = { extraDatabase_1: 3, team_1: 2 }
    expect(await start()).toEqual([...saved.values()])
    expect(opens).toBe(3)
  })
  it('the active database’s own copy is not waited for', async () => {
    unreadable = { extraDatabase_2: 99 }
    expect(await start(100)).toEqual([
      '2',
      '{"a":1}',
      'other',
      undefined,
      'result',
    ])
  })
  it('one that stays so: the app goes on without a result, and logs it', async () => {
    const logged = vi.spyOn(console, 'error').mockReturnValue(undefined)
    unreadable = { run_12: 99 }
    expect(await start()).toEqual([
      '2',
      '{"a":1}',
      'other',
      'own copy',
      undefined,
    ])
    expect(String(logged.mock.calls[0][0])).toBe(
      'Error: Left out what could not be read: could not be read (run_#)'
    )
  })
  it('but never without what is nowhere else', async () => {
    unreadable = { extraDatabase_1: 99, extraDatabase_2: 99, run_12: 99 }
    expect(await start()).toMatch(
      /^StorageUnavailableError: .*could not be read \(extraDatabase_#, run_#\)$/
    )
  })
  it('says so where the database never opens', async () => {
    failedOpens = 99
    expect(await start()).toMatch(/^StorageUnavailableError: .*aborted$/)
    expect(opens).toBe(4)
  })
})
