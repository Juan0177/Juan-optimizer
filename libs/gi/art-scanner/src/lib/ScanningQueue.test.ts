import type { Outstanding } from './processImg'
import { ScanningQueue } from './ScanningQueue'

vi.mock('./processImg', () => ({
  processEntry: async ({ fName }: Outstanding) => {
    if (fName.startsWith('bad'))
      throw new Error('The source image cannot be decoded')
    return { fileName: fName }
  },
}))

const pictures = (...names: string[]) =>
  names.map((fName) => ({ f: {} as File, fName }))
const settled = () => new Promise((resolve) => setTimeout(resolve))

describe('the scanner’s queue', () => {
  let queue: ScanningQueue
  const callback = vi.fn<ScanningQueue['callback']>()
  const last = () => callback.mock.lastCall?.[0]
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    queue = new ScanningQueue(async () => [])
    queue.callback = callback
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('goes past the pictures it can’t read, and names them', async () => {
    queue.addFiles(pictures('bad1', 'bad2', 'bad3', 'good1', 'bad4', 'good2'))
    await settled()
    expect(last()).toEqual({
      processedNum: 2,
      outstandingNum: 0,
      scanningNum: 0,
      unreadable: ['bad1', 'bad2', 'bad3', 'bad4'],
    })
    expect(queue.shiftProcessed()?.fileName).toBe('good1')
    expect(queue.shiftProcessed()?.fileName).toBe('good2')
  })

  it('names them until the next pictures, or until it is cleared', async () => {
    queue.addFiles(pictures('bad1'))
    await settled()
    queue.addFiles(pictures('good1'))
    await settled()
    expect(last()?.unreadable).toEqual([])
    // (one still waits to be taken: these belong together)
    queue.addFiles(pictures('bad2'))
    await settled()
    queue.addFiles(pictures('good2'))
    await settled()
    expect(last()?.unreadable).toEqual(['bad2'])
    queue.clearQueue()
    expect(last()).toEqual({
      processedNum: 0,
      outstandingNum: 0,
      scanningNum: 0,
      unreadable: [],
    })
  })

  it('drops what it was still reading when it is cleared', async () => {
    queue.addFiles(pictures('good1', 'bad1'))
    queue.clearQueue()
    await settled()
    expect(last()).toMatchObject({ processedNum: 0, unreadable: [] })
  })
})
