import { textsFromImage } from './ScanningUtil'

const createWorker = vi.hoisted(() => vi.fn())
vi.mock('tesseract.js', () => ({
  createWorker,
  createScheduler: () => {
    const readers: string[] = []
    return {
      addWorker: (reader: string) => readers.push(reader),
      addJob: async () => ({ data: { lines: [{ text: readers[0] }] } }),
      terminate: () => undefined,
    }
  },
}))
vi.mock('@genshin-optimizer/common/img-util', () => ({
  imageDataToCanvas: () => undefined,
}))

describe('reading a picture when the connection is lost for a moment', () => {
  const scan = () => textsFromImage({} as ImageData)
  let isOnline = true
  const load = vi.fn(async () => {
    if (!isOnline) throw new TypeError('Failed to fetch')
    return new Response('data')
  })
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', load)
    load.mockClear()
    createWorker.mockReset()
    // (as the real one: it never ends when the data don't load)
    createWorker.mockImplementation((_language, _oem, { errorHandler }) => {
      if (isOnline) return Promise.resolve('read')
      errorHandler('TypeError: Failed to fetch')
      return new Promise(() => undefined)
    })
  })
  afterEach(() => {
    isOnline = true
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('asks for nothing else while all is well', async () => {
    await expect(scan()).resolves.toEqual(['read'])
    expect(createWorker).toHaveBeenCalledTimes(2)
    expect(load).not.toHaveBeenCalled()
  })

  it('reads it once the connection is back', async () => {
    isOnline = false
    const read = scan()
    await vi.advanceTimersByTimeAsync(500)
    expect(load).toHaveBeenCalledTimes(1)
    isOnline = true
    await vi.advanceTimersByTimeAsync(1000)
    await expect(read).resolves.toEqual(['read'])
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('starts its readers again when they say nothing for a minute', async () => {
    const start = createWorker.getMockImplementation()
    createWorker.mockImplementation(() => new Promise(() => undefined))
    const read = scan()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(createWorker).toHaveBeenCalledTimes(2)
    createWorker.mockImplementation(start!)
    await vi.advanceTimersByTimeAsync(2000)
    await expect(read).resolves.toEqual(['read'])
    expect(createWorker).toHaveBeenCalledTimes(4)
  })

  it('says why when it stays lost, and the next picture is tried anew', async () => {
    isOnline = false
    const read = expect(scan()).rejects.toThrow('Failed to fetch')
    await vi.advanceTimersByTimeAsync(5000)
    await read
    expect(createWorker).toHaveBeenCalledTimes(4)
    isOnline = true
    await expect(scan()).resolves.toEqual(['read'])
  })
})
