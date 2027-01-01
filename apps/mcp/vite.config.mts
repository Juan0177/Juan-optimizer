import { resolve } from 'node:path'
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vite'
import { testTier } from '../../engine/tools/testTier.mjs'
import pkg from '../../package.json' with { type: 'json' }
import { artNamesPlugin } from '../frontend/vite-plugin-art-list.mts'
import {
  type BetaContent,
  readBetaContent,
  releasedOnlyPlugin,
} from '../frontend/vite-plugin-released.mts'
import { CANVAS, SCRIPTS } from './manifests.mts'
import { packagePlugin } from './vite-plugin-package.mts'
import { engineWorkersPlugin } from './vite-plugin-workers.mts'

/** GO_BETA=1: with the unreleased content, for the numbers of the beta site's pages (tools/seo-builds) */
const isBeta = process.env.GO_BETA === '1'
const unreleased = readBetaContent(
  resolve(import.meta.dirname, '../frontend/beta-content.json')
)
const leftOut: BetaContent = isBeta
  ? {
      characters: [],
      weapons: [],
      artifactSets: [],
      pageSlugs: [],
      leakNames: [],
    }
  : unreleased

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/mcp',

  // (players install it: unreleased content stays out, as on stellaroptimizer.com)
  plugins: [
    !isBeta && releasedOnlyPlugin(leftOut, { locales: false }),
    nxViteTsPaths(),
    artNamesPlugin(),
    engineWorkersPlugin(),
    packagePlugin(leftOut),
  ],

  define: {
    __VERSION__: JSON.stringify(pkg.version),
    __GO_BETA_KITS__: String(isBeta),
    // (`giveWorkers`; Bun's and Deno's own can't run the engine's scripts)
    Worker: 'globalThis.EngineWorker',
    // (Node's own asks for a file to keep it in)
    localStorage: 'undefined',
    'globalThis.localStorage': 'undefined',
  },

  // everything goes into the scripts: npx then has one small package to fetch
  // (only the canvas stays a package of its own: it is made for each kind of computer)
  ssr: { noExternal: true as const, external: [CANVAS] },

  build: {
    ssr: true,
    outDir: isBeta ? '../../dist/apps/mcp-beta' : '../../dist/apps/mcp',
    emptyOutDir: true,
    target: 'node18',
    minify: true,
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
    rolldownOptions: {
      input: {
        main: 'src/main.ts',
        engine: 'src/engine.ts',
        worker: 'src/worker.ts',
      },
      output: {
        entryFileNames: `${SCRIPTS}/[name].mjs`,
        chunkFileNames: `${SCRIPTS}/[name]-[hash].mjs`,
        banner: ({ name }: { name: string }) =>
          name === 'main' ? '#!/usr/bin/env node' : '',
      },
      treeshake: {
        // (workspace libraries are imported through barrel files, as in the site's build)
        moduleSideEffects: (id: string) =>
          /\/(libs|engine)\//.test(id) ? false : undefined,
      },
    },
  },

  test: {
    watch: false,
    globals: true,
    environment: 'node',
    ...testTier('src/**/*', 'ts'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/mcp',
      provider: 'v8' as const,
    },
  },
}))
