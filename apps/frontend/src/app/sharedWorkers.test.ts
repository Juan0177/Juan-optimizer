// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type Rolldown } from 'vite'
import { sharedWorkers } from '../../vite-plugin-shared-workers.mjs'

const SITE = {
  'data.ts': `export const data = 'the game data, ${'x'.repeat(500)}'`,
  'main.ts': `
    new Worker(new URL('./run.worker.ts', import.meta.url), { type: 'module' })
    new Worker(
      // (as it is written where a comment has to stand before the address)
      new URL('./play.worker.ts', import.meta.url),
      { type: 'module' }
    )`,
  'run.worker.ts': `
    import { data } from './data'
    new Worker(new URL('./play.worker.ts', import.meta.url), { type: 'module' })
    self.postMessage('run ' + data)`,
  'play.worker.ts': `
    import { data } from './data'
    self.postMessage('play ' + data)`,
}

describe('the workers built in one go', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'shared-workers-'))
    for (const [name, code] of Object.entries(SITE))
      writeFileSync(join(dir, name), code)
  })
  afterEach(() => rmSync(dir, { recursive: true }))

  it('share their code, and are started by their own file from the page and from each other', async () => {
    const workers = sharedWorkers([dir], () => [])
    const built = await build({
      configFile: false,
      logLevel: 'error',
      root: dir,
      base: './',
      plugins: [workers.plugin],
      build: { write: false, rolldownOptions: { input: join(dir, 'main.ts') } },
    })
    const files = new Map(
      (built as Rolldown.RolldownOutput).output.map((file) => [
        file.fileName,
        file.type === 'chunk' ? file.code : String(file.source),
      ])
    )
    const named = (start: string) =>
      [...files.keys()].filter((name) => name.startsWith(`assets/${start}`))
    const [run, ...otherRuns] = named('run.worker-')
    const [play, ...otherPlays] = named('play.worker-')
    expect([otherRuns, otherPlays]).toEqual([[], []])
    const startedIn = (name: string) =>
      [...files.get(name)!.matchAll(/new URL\([`'"]([^`'"]+)/g)].map(
        ([, file]) => `assets/${file}`
      )
    expect(startedIn(named('main-')[0])).toEqual([run, play])
    expect(startedIn(run)).toEqual([play])
    const withData = [...files].filter(([, code]) =>
      code.includes('the game data')
    )
    expect(withData).toHaveLength(1)
    expect([...workers.files].sort()).toEqual(
      [run, play, withData[0][0]].sort()
    )
  })
})
