import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vite'
import { testTier } from '../../../engine/tools/testTier.mjs'

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gi/drive-sync',
  plugins: [nxViteTsPaths()],
  test: {
    watch: false,
    globals: true,
    environment: 'jsdom',
    ...testTier('src/**/*', 'ts,tsx'),
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gi/drive-sync',
      provider: 'v8' as const,
    },
  },
}))
