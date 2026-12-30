import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SCRIPT, writeOldStarts } from './old-starts.mjs'

describe('the start scripts of builds the site no longer has', () => {
  it('are written, but over none the site has', () => {
    const site = mkdtempSync(join(tmpdir(), 'old-starts-'))
    const read = (name) => readFileSync(join(site, 'assets', name), 'utf8')
    mkdirSync(join(site, 'assets'))
    writeFileSync(join(site, 'assets', 'index-there.js'), 'app')
    expect(writeOldStarts(site, ['index-gone.js', 'index-there.js'])).toBe(1)
    expect(read('index-gone.js')).toBe(SCRIPT)
    expect(read('index-there.js')).toBe('app')
    expect(writeOldStarts(site, ['index-gone.js', 'index-there.js'])).toBe(0)
    rmSync(site, { recursive: true })
  })

  const open = async ({ caches, ...storage } = {}) => {
    const location = { href: 'https://site.test/#/teams', reload: vi.fn() }
    const marks = new Map()
    const sessionStorage = {
      getItem: (key) => marks.get(key) ?? null,
      setItem: (key, value) => marks.set(key, value),
      ...storage,
    }
    const run = async () => {
      new Function('location', 'sessionStorage', 'caches', SCRIPT)(
        location,
        sessionStorage,
        caches
      )
      await new Promise((resolve) => setTimeout(resolve))
    }
    await run()
    return { reload: location.reload, run }
  }

  it('load the page anew once, without the old copy of it', async () => {
    const forget = vi.fn(async () => true)
    const { reload, run } = await open({
      caches: {
        keys: async () => ['go-cache-old', 'go-files'],
        open: async () => ({ delete: forget }),
      },
    })
    expect(forget.mock.calls.map(([page]) => page)).toEqual([
      'https://site.test/',
      'https://site.test/',
    ])
    expect(reload).toHaveBeenCalledTimes(1)
    await run()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('load it anew without a cache, but never where that could go on for ever', async () => {
    expect((await open()).reload).toHaveBeenCalledTimes(1)
    const { reload } = await open({
      getItem: () => {
        throw new Error('blocked')
      },
    })
    expect(reload).not.toHaveBeenCalled()
  })
})
