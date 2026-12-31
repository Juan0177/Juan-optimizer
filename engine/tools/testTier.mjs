import { fileURLToPath } from 'node:url'

// Which test files a vitest run collects, by TEST_TIER (see AGENTS.md, Tests):
//   fast (default)  *.test.ts, except the two below
//   slow            *.slow.test.ts: exhaustive oracles and whole optimizer runs
//   tools           *.tool.test.ts: env-driven reports and comparisons, never in CI
//   all             every test file
// CI's machines have a quarter of the cores, and slower ones
const CI = !!process.env['CI']
const TIMEOUT = {
  fast: CI ? 120_000 : 20_000,
  slow: 600_000,
  tools: 3_600_000,
  all: 600_000,
}
const NEVER = ['**/node_modules/**', '**/dist/**']
const YIELD = fileURLToPath(new URL('./yieldBetweenTests.mjs', import.meta.url))

export function testTier(
  base = 'src/**/*',
  extensions = 'ts',
  setupFiles = []
) {
  const tier = process.env['TEST_TIER'] ?? 'fast'
  if (!(tier in TIMEOUT))
    throw new Error(`TEST_TIER=${tier}: use fast, slow, tools or all`)
  const ext = extensions.includes(',') ? `{${extensions}}` : extensions
  const files = (kind) => `${base}.${kind}.${ext}`
  const include =
    tier === 'slow'
      ? [files('slow.test')]
      : tier === 'tools'
        ? [files('tool.test')]
        : [files('test'), files('spec')]
  const exclude =
    tier === 'fast' ? [...NEVER, '**/*.slow.test.*', '**/*.tool.test.*'] : NEVER
  return {
    include,
    exclude,
    testTimeout: TIMEOUT[tier],
    hookTimeout: CI ? 60_000 : 10_000,
    passWithNoTests: tier !== 'fast',
    setupFiles: tier === 'fast' ? setupFiles : [...setupFiles, YIELD],
  }
}
