// All workers of the site, built in one go. Vite builds each by itself, with its own copy of the
// engine and the game data (3 MB): a run starts up to six of them, new after every deploy, and on a
// slow line none came in time. Built together they share those scripts.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  build,
  normalizePath,
  type Plugin,
  type PluginOption,
  type ResolvedConfig,
  type Rolldown,
} from 'vite'

/** The address of a script to come: only workers have one, `new Worker(new URL('./some.worker.ts'…` */
const ADDRESS = /new URL\('(\.{1,2}\/[^']+\.ts)', import\.meta\.url\)/g

const workerFile = (from: string, path: string) =>
  normalizePath(resolve(dirname(from), path))

/** The files started as workers anywhere in `dirs` */
function workersIn(dirs: string[]) {
  const files = new Set<string>()
  for (const dir of dirs)
    for (const name of readdirSync(dir, {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (!/\.tsx?$/.test(name) || /node_modules|\.test\./.test(name)) continue
      const from = resolve(dir, name)
      for (const [, path] of readFileSync(from, 'utf8').matchAll(ADDRESS))
        files.add(workerFile(from, path))
    }
  return [...files]
}

/** Workers are started by the address of what `emit` makes of their file (its reference id) */
const startedBy = (
  emit: (context: Rolldown.PluginContext, file: string) => string | undefined
): Plugin['transform'] => ({
  filter: { code: 'import.meta.url' },
  handler(code, id) {
    return {
      code: code.replace(ADDRESS, (asWritten, path) => {
        const reference = emit(this, workerFile(id, path))
        return reference
          ? `new URL(import.meta.ROLLDOWN_FILE_URL_${reference})`
          : asWritten
      }),
      map: null,
    }
  },
})

/**
 * `dirs`: where workers are started from; `plugins`: what they are built with. `files`: the scripts
 * of all of them, once the build has begun, those that hold most first.
 */
export function sharedWorkers(dirs: string[], plugins: () => PluginOption[]) {
  let config: ResolvedConfig
  const references = new Map<string, string>()
  const files: string[] = []

  const buildAll = async () => {
    const { root, base, mode, define } = config
    const { outDir, assetsDir, sourcemap, target, minify } = config.build
    const built = await build({
      configFile: false,
      logLevel: 'warn',
      root,
      base,
      mode,
      define,
      plugins: [
        {
          name: 'go-nested-workers',
          enforce: 'pre',
          transform: startedBy((context, id) =>
            context.emitFile({ type: 'chunk', id })
          ),
        } satisfies Plugin,
        ...plugins(),
      ],
      build: {
        write: false,
        outDir,
        copyPublicDir: false,
        modulePreload: false,
        reportCompressedSize: false,
        chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
        sourcemap,
        target,
        minify,
        rolldownOptions: {
          input: workersIn(dirs),
          output: {
            entryFileNames: `${assetsDir}/[name]-[hash].js`,
            chunkFileNames: `${assetsDir}/workers-[name]-[hash].js`,
          },
        },
      },
    })
    return (built as Rolldown.RolldownOutput).output
  }

  const plugin: Plugin = {
    name: 'go-shared-workers',
    apply: 'build',
    enforce: 'pre',
    configResolved(resolved) {
      config = resolved
    },
    async buildStart() {
      const output = await buildAll()
      const chunks = output
        .filter((file) => file.type === 'chunk')
        .sort((a, b) => b.code.length - a.code.length)
      files.push(...chunks.map((chunk) => chunk.fileName))
      const entries = new Set(
        chunks.filter((c) => c.isEntry).map((c) => c.fileName)
      )
      for (const { fileName, imports } of chunks)
        if (imports.some((name) => entries.has(name)))
          this.error(`${fileName} would start another worker in its own`)
      for (const file of output) {
        const reference = this.emitFile({
          type: 'asset',
          fileName: file.fileName,
          source: file.type === 'chunk' ? file.code : file.source,
        })
        if (file.type === 'chunk' && file.isEntry && file.facadeModuleId)
          references.set(normalizePath(file.facadeModuleId), reference)
      }
    },
    transform: startedBy((_, file) => references.get(file)),
  }
  return { plugin, files: files as readonly string[] }
}
