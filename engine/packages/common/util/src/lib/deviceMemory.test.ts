import { deviceMemoryGb } from './deviceMemory'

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
    ['little in Chrome on an iPhone', { userAgent: chromeOnIphone }, 4],
    ['nothing in Firefox', { userAgent: firefox }, undefined],
  ])('is %s', (_, navigator, gb) => {
    vi.stubGlobal('navigator', navigator)
    expect(deviceMemoryGb()).toBe(gb)
  })

  it('is nothing outside a browser', () => {
    vi.stubGlobal('navigator', undefined)
    expect(deviceMemoryGb()).toBeUndefined()
  })
})
