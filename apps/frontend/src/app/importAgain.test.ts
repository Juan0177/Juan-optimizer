import { importHelpers } from './importAgain'

/** As the import helper runs them: their text alone */
const helpers = (): typeof import('./importAgain') =>
  new Function(`${importHelpers}\nreturn { importAgain, arrives }`)()
const CHROME =
  'Failed to fetch dynamically imported module: https://a.b/assets/x-Ab12.js'
const SAFARI = 'Importing a module script failed.'

const see = (state: 'hidden' | 'visible') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
}

const by = (vendor: string) =>
  vi.spyOn(navigator, 'vendor', 'get').mockReturnValue(vendor)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
})

describe('importAgain', () => {
  const resolve = () => undefined
  const run = async (load: () => Promise<unknown>) => {
    const result = helpers()
      .importAgain(load, resolve)
      .catch((error: Error) => error)
    await vi.advanceTimersByTimeAsync(5000)
    return result
  }

  it('asks again for a script that did not arrive', async () => {
    for (const message of [CHROME, SAFARI]) {
      const load = vi
        .fn()
        .mockRejectedValueOnce(new TypeError(message))
        .mockRejectedValueOnce(new TypeError(message))
        .mockResolvedValue('part')
      expect(await run(load)).toBe('part')
      expect(load).toHaveBeenCalledTimes(3)
    }
  })

  it('gives up after the third time, with the name of the file', async () => {
    let times = 0
    const load = (message: string) => {
      const fails = async () => {
        times++
        throw new TypeError(message)
      }
      // (the text of a built `import()`)
      return Object.assign(fails, {
        toString: () => '()=>import(`./src-Ab12.js`)',
      })
    }
    expect(await run(load(SAFARI))).toMatchObject({
      message: `${SAFARI} ./src-Ab12.js`,
    })
    expect(times).toBe(3)
    expect(await run(load(CHROME))).toMatchObject({
      message: CHROME,
      script: './src-Ab12.js',
    })
  })

  it('waits for a lost connection, half a minute at most', async () => {
    let isBack = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (!isBack) throw new TypeError('Load failed')
      })
    )
    const load = vi.fn(async () => {
      if (!isBack) throw new TypeError(SAFARI)
      return 'part'
    })
    const { importAgain } = helpers()
    const first = importAgain(load, resolve)
    await vi.advanceTimersByTimeAsync(20_000)
    isBack = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(await first).toBe('part')
    expect(load.mock.calls.length).toBeLessThan(13)

    isBack = false
    const failed = vi.fn()
    importAgain(load, resolve).catch(failed)
    await vi.advanceTimersByTimeAsync(29_000)
    expect(failed).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(failed).toHaveBeenCalledOnce()
  })

  it('does not run a script again that threw', async () => {
    const load = vi.fn().mockRejectedValue(new Error('boom'))
    expect(await run(load)).toMatchObject({ message: 'boom' })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('waits while the page is out of sight, however often that was', async () => {
    let times = 0
    const result = helpers().importAgain(async () => {
      if (++times > 5) return 'part'
      see('hidden')
      throw new TypeError(SAFARI)
    }, resolve)
    for (let i = 1; i <= 5; i++) {
      await vi.advanceTimersByTimeAsync(60_000)
      expect(times).toBe(i)
      see('visible')
      await vi.advanceTimersByTimeAsync(300)
    }
    expect(await result).toBe('part')
  })

  it('does not ask again while the page is out of sight', async () => {
    const load = vi.fn().mockRejectedValue(new TypeError(SAFARI))
    helpers()
      .importAgain(load, resolve)
      .catch(() => undefined)
    await vi.advanceTimersByTimeAsync(100)
    see('hidden')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(1)
    see('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('arrives', () => {
  const FILE = 'https://a.b/assets/x-Ab12.js'
  const links = () => Array.from(document.head.querySelectorAll('link'))
  const inSafari = (preloads = true) => {
    by('Apple Computer, Inc.')
    // (jsdom has no `supports`)
    Object.assign(DOMTokenList.prototype, { supports: () => preloads })
  }
  const isDone = async (promise: Promise<unknown> | undefined) => {
    let done = false
    promise?.then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(0)
    return done
  }

  it('has nothing to wait for outside Safari, for styles and for what is there', () => {
    const { arrives } = helpers()
    by('Google Inc.')
    expect(arrives(FILE)).toBeUndefined()
    inSafari()
    expect(arrives('https://a.b/assets/x-Ab12.css')).toBeUndefined()
    document.head.innerHTML = `<link rel="modulepreload" href="${FILE}">`
    expect(arrives(FILE)).toBeUndefined()
    expect(links()).toHaveLength(1)
  })

  it('preloads a script once, and waits until it arrived', async () => {
    inSafari()
    const { arrives } = helpers()
    const first = arrives(FILE)
    expect(arrives(FILE)).toBe(first)
    expect(links().map((link) => [link.rel, link.href])).toEqual([
      ['modulepreload', FILE],
    ])
    expect(await isDone(first)).toBe(false)
    links()[0].dispatchEvent(new Event('load'))
    expect(await isDone(first)).toBe(true)
  })

  it('is waited for by an import, of the script it names', async () => {
    inSafari()
    const load = Object.assign(vi.fn().mockResolvedValue('part'), {
      toString: () => '()=>import(`./x-Ab12.js`)',
    })
    const result = helpers().importAgain(load, (file) => {
      expect(file).toBe('./x-Ab12.js')
      return FILE
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(links()[0].href).toBe(FILE)
    expect(load).not.toHaveBeenCalled()
    links()[0].dispatchEvent(new Event('load'))
    expect(await result).toBe('part')
  })

  it('fetches one that was cut until it arrived', async () => {
    inSafari()
    const fetched = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Load failed'))
      .mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(1) })
    vi.stubGlobal('fetch', fetched)
    const arrived = helpers().arrives(FILE)
    links()[0].dispatchEvent(new Event('error'))
    expect(await isDone(arrived)).toBe(false)
    await vi.advanceTimersByTimeAsync(300)
    expect(await isDone(arrived)).toBe(true)
    expect(fetched.mock.calls).toEqual([[FILE], [FILE]])
  })

  it('fetches every script where none can be preloaded (Safari 16)', async () => {
    inSafari(false)
    const fetched = vi
      .fn()
      .mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(1) })
    vi.stubGlobal('fetch', fetched)
    expect(await isDone(helpers().arrives(FILE))).toBe(true)
    expect(fetched).toHaveBeenCalledWith(FILE)
    expect(links()).toEqual([])
  })

  it('gives up in the end, and asks anew the next time', async () => {
    inSafari()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('no')))
    const { arrives } = helpers()
    const arrived = arrives(FILE)
    links()[0].dispatchEvent(new Event('error'))
    await vi.advanceTimersByTimeAsync(25_000)
    expect(await isDone(arrived)).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await isDone(arrived)).toBe(true)
    document.head.innerHTML = ''
    expect(arrives(FILE)).not.toBe(arrived)
  })
})
