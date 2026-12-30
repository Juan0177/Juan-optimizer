/** The browser's databases as Safari up to 18 serves them: a document made before `lose` stays cut off */
function browser() {
  const saved = new Map<string, unknown>([['team_2', '{"value":0}']])
  const meta = new Map<string, unknown>([['moved', { at: 1, keys: [] }]])
  const connections = new Set<{ onclose?: () => void; closed?: boolean }>()
  let server = 0
  const lost = () =>
    Object.assign(Object.create(null), {
      name: 'UnknownError',
      message:
        'Connection to Indexed Database server lost. Refresh the page to try again',
    })
  const answer = (value: () => unknown, isAsked = () => true) => {
    const request: Record<string, unknown> = {}
    setTimeout(() => {
      if (!isAsked()) return
      try {
        request['result'] = value()
      } catch (error) {
        request['error'] = error
        ;(request['onerror'] as () => void)()
        return
      }
      ;(request['onsuccess'] as (() => void) | undefined)?.()
    })
    return request
  }
  const connect = () => {
    const db: Record<string, unknown> & { closed?: boolean } = {
      close: () => undefined,
      transaction: (stores: string | string[]) => {
        if (db.closed) throw new Error('The database connection is closing')
        const tx: Record<string, unknown> = {
          objectStore: (name: string) => {
            const store = name === 'meta' ? meta : saved
            return {
              get: (key: string) => answer(() => store.get(key)),
              getAllKeys: () => answer(() => [...store.keys()]),
              getAll: () => answer(() => [...store.values()]),
              put: (value: unknown, key: string) => store.set(key, value),
            }
          },
        }
        // (after the answers to its requests)
        setTimeout(
          () => (tx['oncomplete'] as (() => void) | undefined)?.(),
          stores.length
        )
        return tx
      },
    }
    connections.add(db)
    return db
  }
  /** (what waits in a frame that is gone gets no answer) */
  const documentOf = (madeAt: number, isThere = () => true) => ({
    open: vi.fn(() =>
      answer(() => {
        if (madeAt !== server) throw lost()
        return connect()
      }, isThere)
    ),
  })
  const frames: { hidden?: boolean; isThere: boolean }[] = []
  const page = documentOf(server)
  vi.stubGlobal('indexedDB', page)
  vi.stubGlobal('document', {
    createElement: () => {
      const frame = {
        isThere: false,
        contentWindow: undefined as unknown,
        remove: () => {
          frame.isThere = false
        },
      }
      return frame
    },
    body: {
      append: (frame: (typeof frames)[number] & { contentWindow: unknown }) => {
        frame.isThere = true
        frame.contentWindow = {
          indexedDB: documentOf(server, () => frame.isThere),
        }
        frames.push(frame)
      },
    },
    addEventListener: () => undefined,
  })
  return {
    saved,
    page,
    frames,
    lose(withData = false) {
      server++
      if (withData) for (const store of [saved, meta]) store.clear()
      for (const db of connections) {
        db.closed = true
        db.onclose?.()
      }
      connections.clear()
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a page that the browser cut off from its databases', () => {
  const opening = async () => {
    const { withIndexedDb } = await import('./indexedDb.js')
    return () =>
      withIndexedDb(
        (factory) =>
          new Promise<IDBDatabase>((resolve, reject) => {
            const request = factory.open('test', 1)
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
          })
      )
  }

  it('opens them in one frame, and in a new one once that is cut off too', async () => {
    const { lose, frames, page } = browser()
    const open = await opening()
    const all = async () => {
      const opened = Promise.all([open(), open()])
      await vi.runAllTimersAsync()
      return opened
    }
    await all()
    expect(frames).toHaveLength(0)
    lose()
    await all()
    await all()
    expect(frames).toMatchObject([{ hidden: true, isThere: true }])
    expect(page.open).toHaveBeenCalledTimes(4)
    lose()
    expect(await all()).toHaveLength(2)
    expect(frames.map(({ isThere }) => isThere)).toEqual([false, true])
  })

  it('is told apart from one whose databases fail for another reason', async () => {
    const { frames, page } = browser()
    const open = await opening()
    const refused = new Error('Internal error opening backing store')
    page.open.mockImplementation(() => {
      throw refused
    })
    await expect(open()).rejects.toBe(refused)
    vi.stubGlobal('indexedDB', undefined)
    await expect(open()).rejects.toThrow('IndexedDB is not available')
    expect(frames).toHaveLength(0)
  })

  const start = async () => {
    const local = new Map([['go_storage', 'indexeddb']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    })
    const { openAppStorage } = await import('./appStorage.js')
    const { DBCachedStorage } = await import('./DBCachedStorage.js')
    const opened = openAppStorage({ name: 'test', keepLocal: () => false })
    await vi.runAllTimersAsync()
    const { storage } = await opened
    if (!(storage instanceof DBCachedStorage)) throw new Error('not cached')
    return async (value: number) => {
      storage.set('team_1', { value })
      await vi.advanceTimersByTimeAsync(100)
      expect(storage.error).toBeUndefined()
      expect(storage.unsaved).toBe(false)
    }
  }

  it('goes on saving what changes', async () => {
    const { lose, saved } = browser()
    const change = await start()
    for (const value of [1, 2, 3]) {
      await change(value)
      expect(saved.get('team_1')).toBe(JSON.stringify({ value }))
      lose()
    }
  })

  it('saves all it holds where the data went with them, as in a private window', async () => {
    const { lose, saved } = browser()
    const change = await start()
    lose(true)
    await change(1)
    expect([...saved]).toEqual([
      ['team_2', '{"value":0}'],
      ['team_1', '{"value":1}'],
    ])
    // (only then: what another tab saved since stays)
    saved.set('team_2', '{"value":9}')
    lose()
    await change(2)
    expect(saved.get('team_2')).toBe('{"value":9}')
  })
})
