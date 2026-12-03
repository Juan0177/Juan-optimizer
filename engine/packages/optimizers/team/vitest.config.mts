import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: __dirname,
  plugins: [nxViteTsPaths()],
  worker: { plugins: () => [nxViteTsPaths()] },
  test: {
    name: 'engine-optimizers-team',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
  },
})
