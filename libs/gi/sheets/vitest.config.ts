import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vitest/config'
import { testTier } from '../../../engine/tools/testTier.mjs'

export default defineConfig({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/test',

  plugins: [nxViteTsPaths()],

  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [ nxViteTsPaths() ],
  // },

  test: {
    name: 'gi-sheets',
    globals: true,
    cache: { dir: '../../../node_modules/.vitest' },
    environment: 'jsdom',
    ...testTier('src/**/*', 'ts,tsx'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/test',
      provider: 'v8',
    },
  },
})
