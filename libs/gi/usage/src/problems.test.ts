import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProblemPost, UsagePost } from './post'
import { reportProblem } from './problems'
import { startUsage, stopUsage } from './start'

let posts: UsagePost[]
const own = `${location.origin}/assets/app-Ab12.js`

/** An error as one of the site's scripts throws it */
const errorAt = (message: string, from = own) => {
  const error = new TypeError(message)
  error.stack = `TypeError: ${message}\n    at f (${from}:1:20)\n    at Array.map (<anonymous>)\n    at g (${from}:1:90)`
  return error
}
/** From here on, scripts are at the site's addresses, not the test's */
const { prepareStackTrace } = Error
const beOnSite = () => {
  Error.prepareStackTrace = (error, places) =>
    [error, ...places.map((_, i) => `    at f${i} (${own}:1:${i})`)].join('\n')
}
const uncaught = (init: ErrorEventInit) =>
  window.dispatchEvent(new ErrorEvent('error', init))
const rejected = (reason: unknown) =>
  window.dispatchEvent(
    Object.assign(new Event('unhandledrejection'), { reason })
  )
async function told() {
  await vi.advanceTimersByTimeAsync(5000)
  return posts.flatMap(({ problems = [] }) => problems)
}
const start = (early?: Parameters<typeof startUsage>[1]) =>
  startUsage(
    {
      url: 'https://counts.test',
      version: '1.0.0',
      build: 'b1',
      shown: () => 'en',
      page: () => 'home',
      isTranslated: () => false,
    },
    early
  )

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  posts = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, { body }: { body: string }) => {
      posts.push(JSON.parse(body))
      return { ok: true }
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  start()
})
afterEach(() => {
  Error.prepareStackTrace = prepareStackTrace
  stopUsage()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const one = async (): Promise<ProblemPost> => {
  const problems = await told()
  expect(problems).toHaveLength(1)
  return problems[0]
}

describe('errors are told by themselves', () => {
  it('an uncaught one, with the places it came through', async () => {
    const error = errorAt('boom')
    uncaught({ error, message: 'Uncaught TypeError: boom', filename: own })
    expect(await one()).toMatchObject({
      kind: 'error',
      message: 'TypeError: boom',
      stack: 'at f (app-Ab12.js:1:20)\nat g (app-Ab12.js:1:90)',
      times: 1,
    })
  })

  it('with the memory in use and the most the browser gives, where it tells', async () => {
    uncaught({ error: errorAt('boom'), message: 'boom', filename: own })
    expect(await one()).not.toHaveProperty('limit')
    vi.stubGlobal(
      'performance',
      Object.assign(Object.create(performance), {
        memory: { usedJSHeapSize: 9.1e8, jsHeapSizeLimit: 1_073_741_824 },
      })
    )
    uncaught({ error: errorAt('again'), message: 'again', filename: own })
    const problems = await told()
    expect(problems.at(-1)).toMatchObject({ heap: 910, limit: 1074 })
  })

  it('one thrown as a text, by the place alone', async () => {
    uncaught({ message: 'Uncaught gone', filename: own, lineno: 3, colno: 9 })
    expect(await one()).toMatchObject({
      message: 'Uncaught gone',
      stack: 'app-Ab12.js:3:9',
    })
  })

  it('a rejection nobody handled, with its cause', async () => {
    rejected(Object.assign(errorAt('boom'), { cause: new Error('disk') }))
    expect(await one()).toMatchObject({
      kind: 'rejection',
      message: 'TypeError: boom (Error: disk)',
    })
  })

  it('one the app caught and logged, with the words beside it', async () => {
    console.error('Could not save', errorAt('boom'))
    console.warn('Not saved', errorAt('again'))
    console.warn('Only a word')
    expect(await told()).toMatchObject([
      { kind: 'logged', message: 'Could not save TypeError: boom' },
      { kind: 'warned', message: 'Not saved TypeError: again' },
    ])
  })

  it('a text the app logged, by who logged it', async () => {
    beOnSite()
    console.error('No such formula')
    const { message, stack } = await one()
    expect(message).toBe('No such formula')
    // (the first place is the watch's own)
    expect(stack).toMatch(/^at f1 \(app-Ab12\.js:1:1\)\nat f2 /)
  })

  it('a script that did not load, but no picture', async () => {
    const script = document.createElement('script')
    script.type = 'text/plain'
    script.src = own
    const image = document.createElement('img')
    image.src = `${location.origin}/a.png`
    document.body.append(script, image)
    script.dispatchEvent(new Event('error'))
    image.dispatchEvent(new Event('error'))
    script.remove()
    image.remove()
    expect(await one()).toMatchObject({
      kind: 'load',
      message: 'Did not load: app-Ab12.js',
    })
  })

  it('not of a script loaded ahead, which its import asks for again', async () => {
    const link = document.createElement('link')
    link.rel = 'modulepreload'
    link.href = own
    document.body.append(link)
    link.dispatchEvent(new Event('error'))
    link.rel = 'stylesheet'
    link.href = `${location.origin}/assets/style.css`
    link.dispatchEvent(new Event('error'))
    link.remove()
    expect(await told()).toMatchObject([
      { kind: 'load', message: 'Did not load: style.css' },
    ])
  })

  it('a worker’s error, by the place its event has', async () => {
    console.error(
      new ErrorEvent('error', {
        message: 'Uncaught RangeError: too long',
        filename: own,
        lineno: 1,
        colno: 7,
      })
    )
    expect(await one()).toMatchObject({
      message: 'Uncaught RangeError: too long',
      stack: 'app-Ab12.js:1:7',
    })
  })

  it('those from before the app started', async () => {
    start([
      { kind: 'error', value: errorAt('boom'), place: `${own}:1:1` },
      { kind: 'load', value: `Did not load: ${own}` },
    ])
    expect(await told()).toMatchObject([
      { kind: 'error', message: 'TypeError: boom' },
      { kind: 'load', message: 'Did not load: app-Ab12.js' },
    ])
  })
})

describe('one error is told once', () => {
  it('as the crash, when it was logged on the way to the crash screen', async () => {
    const error = errorAt('boom')
    console.error(error)
    reportProblem('crash', error, `\n    at Page (${own}:1:5)\n    at div`)
    console.error('Uncaught error:', error, { componentStack: '' })
    expect(await one()).toMatchObject({
      kind: 'crash',
      message: 'TypeError: boom',
      components: 'at Page (app-Ab12.js:1:5)',
      times: 1,
    })
  })

  it('as the file that did not load, when its rejection comes after', async () => {
    const error = errorAt(`Failed to fetch dynamically imported module: ${own}`)
    window.dispatchEvent(
      Object.assign(new Event('vite:preloadError'), { payload: error })
    )
    rejected(error)
    expect(await one()).toMatchObject({ kind: 'load', times: 1 })
  })

  it('with how often it came, when it comes again as another object', async () => {
    for (let i = 0; i < 3; i++) console.error(errorAt('boom'))
    expect(await one()).toMatchObject({ times: 3 })
  })
})

describe('left out', () => {
  it('what fails since the page goes, but nothing once it stays', async () => {
    window.dispatchEvent(new Event('beforeunload'))
    rejected(errorAt(`error loading dynamically imported module: ${own}`))
    reportProblem('crash', errorAt('e._result is undefined'))
    expect(await told()).toEqual([])
    await vi.advanceTimersByTimeAsync(10_000)
    rejected(errorAt('boom'))
    expect(await one()).toMatchObject({ kind: 'rejection' })
  })

  it('the crash after a missing file, when the app loads the page again', async () => {
    const answer = (event: Event) => event.preventDefault()
    window.addEventListener('vite:preloadError', answer)
    window.dispatchEvent(
      Object.assign(new Event('vite:preloadError', { cancelable: true }), {
        payload: errorAt(`Failed to fetch dynamically imported module: ${own}`),
      })
    )
    await Promise.resolve()
    reportProblem('crash', errorAt("reading 'default'"))
    window.removeEventListener('vite:preloadError', answer)
    expect(await one()).toMatchObject({ kind: 'load' })
  })

  it('what no change of the site can fix', async () => {
    const extension = 'chrome-extension://abc/inject.js'
    uncaught({ error: errorAt('boom', extension), message: 'boom' })
    uncaught({ message: 'Uncaught boom', filename: extension, lineno: 1 })
    const wrapped = errorAt('Failed to fetch', 'moz-extension://abc/fetch.js')
    wrapped.stack += `\n    at check (${own}:6:22914)`
    rejected(wrapped)
    const toItself = new Error(
      'Invalid call to runtime.sendMessage(). Tab not found.'
    )
    toItself.stack = ''
    rejected(toItself)
    uncaught({ message: 'Script error.' })
    uncaught({ message: 'ResizeObserver loop completed with undelivered' })
    rejected(new DOMException('The user aborted a request.', 'AbortError'))
    uncaught({ message: "ReferenceError: Can't find variable: __gCrWeb" })
    const injected = new ReferenceError('U25 is not defined')
    injected.stack = `${injected}\n    at <anonymous>:1:9\n    at ${location.origin}/:1:20`
    uncaught({ error: injected, message: 'boom', filename: location.origin })
    console.error(new Error('IndexedDB is not available'))
    console.error(
      new DOMException(
        'The user denied permission to access the database.',
        'UnknownError'
      )
    )
    console.error(
      new DOMException(
        'IDBFactory.open() called in an invalid security context',
        'SecurityError'
      )
    )
    expect(await told()).toEqual([])
  })

  it('of an error made outside the page, as extensions do, and says what the site’s own one was', async () => {
    const outside = (from: string) => {
      const { message, stack } = errorAt('boom', from)
      return {
        name: 'TypeError',
        message,
        stack,
        [Symbol.toStringTag]: 'Error',
      }
    }
    rejected(outside('webkit-masked-url://hidden/'))
    expect(await told()).toEqual([])
    rejected(outside(own))
    expect(await one()).toMatchObject({ message: 'TypeError: boom' })
  })

  it('but not a frame’s database error, whose class is not the page’s', async () => {
    reportProblem('storage', {
      name: 'UnknownError',
      message: 'Connection lost',
      [Symbol.toStringTag]: 'DOMException',
    })
    expect(await one()).toMatchObject({
      kind: 'storage',
      message: 'UnknownError: Connection lost',
    })
  })

  it('but not a browser without memory, which says no place', async () => {
    uncaught({ message: 'uncaught exception: out of memory' })
    expect(await one()).toMatchObject({ kind: 'error' })
  })

  it('but not when it crashed the app', async () => {
    reportProblem('crash', errorAt('boom', 'chrome-extension://abc/inject.js'))
    expect(await one()).toMatchObject({ kind: 'crash' })
  })

  it('what is in an object: it may be the visitor’s', async () => {
    beOnSite()
    rejected({ team: 'My own words' })
    console.error('Not saved', { note: 'My own words' })
    const problems = await told()
    expect(problems).toHaveLength(2)
    expect(JSON.stringify(problems)).not.toContain('own words')
  })

  it('whom the visitor plays, and with what', async () => {
    beOnSite()
    console.error('No weapon for HuTao', errorAt('No StaffOfHoma of HuTao'))
    const problem = await one()
    expect(problem.message).toBe(
      'No weapon for (character) TypeError: No (weapon) of (character)'
    )
    expect(JSON.stringify(problem)).not.toMatch(/HuTao|Homa/)
  })

  it('an error that cannot be read', async () => {
    const error = new Error('x')
    Object.defineProperty(error, 'message', {
      get() {
        throw new Error('no')
      },
    })
    expect(() => console.error(error)).not.toThrow()
    expect(await told()).toEqual([])
  })
})
