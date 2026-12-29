import { expect, it } from 'vitest'
import { reasonOf } from './wrangler.mjs'

it('says what helps when wrangler has no login or no connection', () => {
  const noLogin =
    "In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work."
  expect(
    reasonOf(JSON.stringify({ error: { text: noLogin } }, null, 2))
  ).toMatch('npx wrangler login')
  expect(
    reasonOf(
      `\n\u001b[31m✘ \u001b[41;97mERROR\u001b[0m \u001b[1m${noLogin}\u001b[0m\n`
    )
  ).toMatch('npx wrangler login')
  expect(reasonOf('✘ [ERROR] fetch failed\n\n  Logs were written')).toBe(
    'no connection to Cloudflare'
  )
})
it('else its own words, without colors and the rest around them', () => {
  expect(
    reasonOf(
      '▲ [WARNING] An old version\n\n\u001b[31m✘ [ERROR]\u001b[0m Too many reads today\n\n  More'
    )
  ).toBe('Too many reads today')
  expect(
    reasonOf(
      '{\n  "error": {\n    "text": "near \\"SELEC\\": syntax error"\n  }\n}'
    )
  ).toContain('syntax error')
  expect(reasonOf('Command failed: npx\nmore')).toBe('Command failed: npx')
})
