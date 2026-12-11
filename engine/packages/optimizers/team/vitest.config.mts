import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vitest/config'
import { testTier } from '../../../tools/testTier.mjs'

export default defineConfig({
  root: __dirname,
  plugins: [nxViteTsPaths()],
  worker: { plugins: () => [nxViteTsPaths()] },
  test: {
    name: 'engine-optimizers-team',
    watch: false,
    globals: true,
    isolate: false,
    environment: 'node',
    ...testTier('src/**/*', 'ts'),
    reporters: ['default'],
  },
})
