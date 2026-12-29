import type { PageName } from '@genshin-optimizer/gi/usage'
import { renderHook } from '@testing-library/react'

const files = { 'team-optimize': ['a.js', 'b.js'], 'team-kqm': ['c.js'] }
const get = vi.fn()
const asked = () => get.mock.calls.map(([file]) => file)

async function open(...pages: PageName[]) {
  const { useRunFiles } = await import('./runFiles')
  const { rerender } = renderHook(({ page }) => useRunFiles(page), {
    initialProps: { page: pages[0] },
  })
  for (const page of pages) {
    rerender({ page })
    await vi.advanceTimersByTimeAsync(1500)
  }
}

describe('the scripts of a run’s workers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    get.mockReset().mockImplementation(async () => new Response('code'))
    vi.stubGlobal('fetch', get)
    vi.stubGlobal('__GO_RUN_FILES__', files)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'connection')
  })

  it('are fetched once, when the page it starts from is opened', async () => {
    await open('home', 'team-kqm', 'team-optimize', 'team-kqm')
    expect(asked()).toEqual(['c.js', 'a.js', 'b.js'])
  })

  it('are asked for twice, and again at the next visit', async () => {
    get
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockRejectedValueOnce(new TypeError('offline'))
    await open('team-kqm', 'home', 'team-kqm', 'home', 'team-kqm')
    expect(asked()).toEqual(['c.js', 'c.js', 'c.js'])
  })

  it('are asked for again when nothing of them comes', async () => {
    get.mockImplementationOnce(
      (_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) =>
          signal!.addEventListener('abort', () => reject(signal!.reason))
        )
    )
    await open('team-kqm')
    await vi.advanceTimersByTimeAsync(9_900)
    expect(asked()).toEqual(['c.js'])
    await vi.advanceTimersByTimeAsync(200)
    expect(asked()).toEqual(['c.js', 'c.js'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked()).toHaveLength(2)
  })

  it('are left alone on a connection that saves data', async () => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true },
      configurable: true,
    })
    await open('team-kqm')
    expect(asked()).toEqual([])
  })
})
