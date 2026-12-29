import type { PageName } from '@genshin-optimizer/gi/usage'
import { renderHook } from '@testing-library/react'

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

describe('the scripts of the workers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    get.mockReset().mockImplementation(async () => new Response('code'))
    vi.stubGlobal('fetch', get)
    vi.stubGlobal('__GO_RUN_FILES__', ['a.js'])
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'connection')
  })

  it('are fetched once, from the team’s page on', async () => {
    vi.stubGlobal('__GO_RUN_FILES__', ['a.js', 'b.js'])
    await open('home', 'teams')
    expect(asked()).toEqual([])
    await open('team', 'team-kqm', 'team-optimize', 'team-kqm')
    expect(asked()).toEqual(['a.js', 'b.js'])
  })

  it('are fetched one after the other', async () => {
    vi.stubGlobal('__GO_RUN_FILES__', ['a.js', 'b.js'])
    let come!: (file: Response) => void
    get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          come = resolve
        })
    )
    await open('team', 'team-optimize')
    expect(asked()).toEqual(['a.js'])
    come(new Response('code'))
    await vi.advanceTimersByTimeAsync(0)
    expect(asked()).toEqual(['a.js', 'b.js'])
  })

  it('are asked for twice, and again at the next visit', async () => {
    get
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockRejectedValueOnce(new TypeError('offline'))
    await open('team-kqm', 'home', 'team-kqm', 'home', 'team-kqm')
    expect(asked()).toEqual(['a.js', 'a.js', 'a.js'])
  })

  it('are asked for again when nothing of them comes', async () => {
    get.mockImplementationOnce(
      (_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) =>
          signal!.addEventListener('abort', () => reject(signal!.reason))
        )
    )
    await open('team-kqm')
    await vi.advanceTimersByTimeAsync(29_900)
    expect(asked()).toEqual(['a.js'])
    await vi.advanceTimersByTimeAsync(200)
    expect(asked()).toEqual(['a.js', 'a.js'])
    await vi.advanceTimersByTimeAsync(90_000)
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
