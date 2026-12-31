// biome-ignore-all lint/style/noRestrictedImports: parts of the same tool
import { afterEach, beforeEach, expect, it } from 'vitest'
import { openTestDb } from '../../share-worker/src/testDb'
import { LINKS, linkNumbers } from './links.mjs'

const NOW = Date.parse('2026-12-31T04:00:00Z')
const TODAY = Math.floor(NOW / 86_400_000)

let database
let made
const add = (site, day) =>
  database.run(
    `INSERT INTO team VALUES ('t${++made}', '', '${site}', 'A team', 'A B', NULL, ${day}, ${TODAY}, 'z.x')`
  )
const numbers = (choices) =>
  linkNumbers(database.rows(LINKS), { site: 'all', days: 7, ...choices }, NOW)

beforeEach(() => {
  database = openTestDb()
  made = 0
  add('released', TODAY)
  add('released', TODAY - 6)
  add('beta', TODAY)
  add('beta', TODAY - 7)
  add('beta', TODAY - 30)
  add('local', TODAY)
})
afterEach(() => database.close())

it('counts the links there are, and those made in the days asked for', () => {
  expect(numbers()).toEqual({
    ...{ links: 5, made: 3 },
    sites: [
      { site: 'beta', links: 3, made: 1 },
      { site: 'released', links: 2, made: 2 },
    ],
  })
  expect(numbers({ days: 30 }).made).toBe(4)
})

it('counts one site alone', () => {
  expect(numbers({ site: 'released' })).toMatchObject({ links: 2, made: 2 })
  expect(numbers({ site: 'local' })).toMatchObject({ links: 1, made: 1 })
})

it('knows no more than the day of a link', () => {
  expect(numbers({ hours: 3 })).toMatchObject({ links: 5, made: undefined })
  expect(numbers({ days: 0 })).toMatchObject({ links: 5, made: undefined })
})

it('works with no links at all', () => {
  expect(linkNumbers([], { site: 'all', days: 7 }, NOW)).toEqual({
    ...{ links: 0, made: 0, sites: [] },
  })
})
