import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vitest/config'
import { testTier } from '../../../engine/tools/testTier.mjs'

const { include, ...tier } = testTier('src/**/*', 'ts,tsx')
const only = (ext: string) =>
  include.map((pattern) => pattern.replace('{ts,tsx}', ext))

// Logic tests (.ts) share their modules; component tests (.tsx) mock modules, so each file gets
// its own. Both need a DOM: the page's modules read document and location as they load.
export default defineConfig({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gi/page-team',
  plugins: [nxViteTsPaths()],
  test: {
    watch: false,
    globals: true,
    reporters: ['default'],
    ...tier,
    projects: [
      {
        extends: true,
        test: {
          name: 'page-team',
          include: only('ts'),
          environment: 'jsdom',
          isolate: false,
        },
      },
      {
        extends: true,
        test: {
          name: 'page-team-ui',
          include: only('tsx'),
          environment: 'jsdom',
        },
      },
    ],
  },
})
