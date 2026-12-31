import { basename, dirname, resolve } from 'node:path'
import type { Plugin } from 'vite'

const SCRIPT = /new URL\(\s*'(\.\/[^']+\.ts)',\s*import\.meta\.url\s*\)/g

/**
 * The scripts the engine starts workers with (`new Worker(new URL('./x.worker.ts', …))`) as files of
 * the package: Vite makes files of them for browsers only
 */
export const engineWorkersPlugin = (): Plugin => ({
  name: 'stellar:engine-workers',
  // (before `Worker` is given its other name)
  enforce: 'pre',
  transform: {
    filter: { id: /\/engine\/.+\.ts$/, code: /new Worker\(/ },
    handler(code, id) {
      return code.replace(SCRIPT, (_, script: string) => {
        const file = this.emitFile({
          type: 'chunk',
          id: resolve(dirname(id), script),
          name: basename(script, '.ts'),
        })
        return `import.meta.ROLLUP_FILE_URL_${file}`
      })
    },
  },
  resolveFileUrl: ({ relativePath }) =>
    `new URL('${relativePath}', import.meta.url).href`,
})
