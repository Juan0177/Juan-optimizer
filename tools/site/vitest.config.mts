import { defineConfig } from 'vite'

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/tools/site',
  test: {
    watch: false,
    globals: true,
    environment: 'node',
    include: ['viewer/**/*.test.mjs'],
    reporters: ['default'],
  },
}))
