import { deviceMemoryGb, isOutOfMemory, noteOutOfMemory } from './deviceMemory'

describe('deviceMemoryGb', () => {
  afterEach(() => vi.unstubAllGlobals())

  const chrome =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'
  const chromeOnIphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0 Mobile/15E148 Safari/604.1'
  const firefox =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0'

  it.each([
    ['what the browser says', { userAgent: chrome, deviceMemory: 16 }, 16],
    ['nothing in Chrome where it doesn’t', { userAgent: chrome }, undefined],
    ['little in Safari', { userAgent: safari }, 4],
    ['less in Chrome on an iPhone', { userAgent: chromeOnIphone }, 2],
    ['nothing in Firefox', { userAgent: firefox }, undefined],
  ])('is %s', (_, navigator, gb) => {
    vi.stubGlobal('navigator', navigator)
    expect(deviceMemoryGb()).toBe(gb)
  })

  it.each([
    ['as it is beside a page of 300 MB', 300e6, 16, 16],
    ['little beside one of 1.2 GB', 1.2e9, 16, 4],
    ['no more than the device has', 1.2e9, 2, 2],
  ])('is %s', (_, totalJSHeapSize, deviceMemory, gb) => {
    vi.stubGlobal('navigator', { userAgent: chrome, deviceMemory })
    vi.stubGlobal('performance', { memory: { totalJSHeapSize } })
    expect(deviceMemoryGb()).toBe(gb)
  })

  it.each([
    ['little', { userAgent: chrome, deviceMemory: 8 }, 4],
    ['less where there was little', { userAgent: safari }, 2],
    ['little where the browser doesn’t say', { userAgent: firefox }, 4],
  ])('is %s for a week after a run took too much', (_, navigator, gb) => {
    vi.useFakeTimers()
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    })
    vi.stubGlobal('navigator', navigator)
    const before = deviceMemoryGb()
    noteOutOfMemory()
    expect(deviceMemoryGb()).toBe(gb)
    vi.advanceTimersByTime(8 * 24 * 60 * 60 * 1000)
    expect(deviceMemoryGb()).toBe(before)
    vi.useRealTimers()
  })

  it('is nothing outside a browser', () => {
    vi.stubGlobal('navigator', undefined)
    expect(deviceMemoryGb()).toBeUndefined()
  })
})

it.each([
  ['out of memory', true],
  [new Error('uncaught exception: out of memory'), true],
  [new RangeError('Array buffer allocation failed'), true],
  [new Error('It broke'), false],
  [undefined, false],
])('knows from %s whether the memory ran out: %s', (error, isOut) => {
  expect(isOutOfMemory(error)).toBe(isOut)
})
