import { importAgain } from './importAgain'

/** As the import helper runs it: its text alone */
const again: typeof importAgain = new Function(`return ${importAgain}`)()
const CHROME =
  'Failed to fetch dynamically imported module: https://a.b/assets/x-Ab12.js'
const SAFARI = 'Importing a module script failed.'

describe('importAgain', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const run = async (load: () => Promise<unknown>) => {
    const result = again(load).catch((error: Error) => error)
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
    expect(await run(load(CHROME))).toMatchObject({ message: CHROME })
  })

  it('does not run a script again that threw', async () => {
    const load = vi.fn().mockRejectedValue(new Error('boom'))
    expect(await run(load)).toMatchObject({ message: 'boom' })
    expect(load).toHaveBeenCalledTimes(1)
  })
})
