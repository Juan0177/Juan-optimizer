import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vite'
import { testTier } from '../../../engine/tools/testTier.mjs'

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gi/ui',

  plugins: [nxViteTsPaths()],

  // Uncomment this if you are using workers.
  worker: {
    plugins: () => [nxViteTsPaths()],
  },

  test: {
    watch: false,
    globals: true,
    environment: 'node',
    ...testTier('src/**/*', 'ts,tsx'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gi/ui',
      provider: 'v8',
    },
  },
}))
