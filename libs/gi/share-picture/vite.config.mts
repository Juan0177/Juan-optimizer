import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vite'
import { testTier } from '../../../engine/tools/testTier.mjs'

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gi/share-picture',
  plugins: [nxViteTsPaths()],
  test: {
    watch: false,
    globals: true,
    environment: 'node',
    ...testTier('src/**/*', 'ts'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gi/share-picture',
      provider: 'v8' as const,
    },
  },
}))
