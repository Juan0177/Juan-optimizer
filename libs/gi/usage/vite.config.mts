import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vite'
import { testTier } from '../../../engine/tools/testTier.mjs'

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gi/usage',
  plugins: [nxViteTsPaths()],
  test: {
    watch: false,
    globals: true,
    environment: 'jsdom',
    ...testTier('src/**/*', 'ts,tsx'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gi/usage',
      provider: 'v8' as const,
    },
  },
}))
