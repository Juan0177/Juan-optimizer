// biome-ignore-all lint/style/noRestrictedImports: parts of the same tool
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { storeVisit } from '../src/store'
import { openTestDb } from '../src/testDb'
import { countDays } from '../src/totals'
import { dayOf, readNewUsage, readUsage } from './store.mjs'
import { problem, visit, where } from './testVisits.mjs'

const NOW = Date.parse('2026-12-28T10:00:00Z')

let database
let cache
let asked
const query = async (sql) => {
  asked.push(sql)
  return sql.split('; ').map((one) => database.rows(one))
}
const add = (id, day, problems = []) =>
  storeVisit(database.db, visit({ id }), problems, where({ day }))
const read = (now = NOW, more = {}) => {
  asked = []
  return readUsage({ query, cache, now, ...more })
}
const idsOf = ({ visits }) => visits.map(({ id }) => id)

beforeEach(() => {
  database = openTestDb()
  cache = mkdtempSync(join(tmpdir(), 'usage-'))
  return () => {
    database.close()
    rmSync(cache, { recursive: true })
  }
})

describe('reads the last 90 days', () => {
  it('all of it, in pages, with what is in the columns', async () => {
    for (let i = 0; i < 7; i++)
      await add(`v${i}`, dayOf(NOW, i % 3), [problem({ id: `p${i % 2}` })])
    const usage = await read(NOW, { page: 2 })
    expect(idsOf(usage)).toEqual(['v2', 'v5', 'v1', 'v4', 'v0', 'v3', 'v6'])
    expect(usage.visits[0]).toMatchObject({
      firsts: ['day'],
      pages: { home: [1, 10] },
      runs: { kqm: { started: 1, done: 1, seconds: [12.5] } },
    })
    expect(usage.cases).toHaveLength(7)
    expect(usage.cases[0]).toMatchObject({ visit: 'v2', trail: ['0 home'] })
    expect(Object.keys(usage.problems)).toEqual(['p0', 'p1'])
    expect(asked.length).toBe(4)
  })

  it('works with nothing in it', async () => {
    expect(await read()).toEqual({
      ...{ readAt: NOW, visits: [], cases: [], problems: {}, daily: [] },
    })
  })
})

describe('keeps the days that are over', () => {
  it('and asks for the others again', async () => {
    await add('old', dayOf(NOW, 40), [problem({ id: 'p1' })])
    await add('open', dayOf(NOW, 1))
    await read()
    database.rows('DELETE FROM visit')
    database.rows('DELETE FROM problem')
    database.rows('DELETE FROM problem_visit')
    await add('today', dayOf(NOW))
    const again = await read()
    expect(idsOf(again)).toEqual(['old', 'today'])
    expect(again.problems.p1.message).toBe('TypeError: x is undefined')
    expect(asked[0]).toContain(`> ('${dayOf(NOW, 2)}', '')`)
  })

  it('reads on from a day whose file can not be read', async () => {
    await add('a', dayOf(NOW, 40))
    await add('b', dayOf(NOW, 20))
    await read()
    writeFileSync(join(cache, `${dayOf(NOW, 30)}.json`), '{"visits":[{"id')
    expect(idsOf(await read())).toEqual(['a', 'b'])
    expect(asked[0]).toContain(`> ('${dayOf(NOW, 30)}', '')`)
  })

  it('for 90 days, and the text of no error that is gone', async () => {
    await add('old', dayOf(NOW, 88), [problem({ id: 'p1' })])
    await read()
    const later = await read(NOW + 5 * 86_400_000)
    expect(idsOf(later)).toEqual([])
    expect(later.problems).toEqual({})
    const days = readdirSync(cache).filter((name) => /^\d/.test(name))
    expect(days.sort()[0]).toBe(`${dayOf(NOW, 84)}.json`)
  })

  it('the totals once they are final', async () => {
    for (const back of [10, 1]) {
      await add(`v${back}`, dayOf(NOW, back))
      await countDays(database.db, NOW - (back - 1) * 86_400_000)
    }
    const count = ({ daily }) =>
      daily.filter(({ kind }) => kind === 'visit').map(({ day }) => day)
    const both = [dayOf(NOW, 10), dayOf(NOW, 1)]
    expect(count(await read())).toEqual(both)
    database.rows(`DELETE FROM daily WHERE day < '${dayOf(NOW, 5)}'`)
    expect(count(await read())).toEqual(both)
  })
})

describe('reads on from what is known', () => {
  const MINUTE = 60_000
  const post = (id, n, now, problems = []) =>
    storeVisit(
      database.db,
      visit({ id, n, seconds: n * 10 }),
      problems,
      where({ day: dayOf(now), minute: now / MINUTE })
    )
  const readOn = (last, now) => {
    asked = []
    return readNewUsage({ query, cache, last, now })
  }

  it('only the visits heard from since, each as it is now', async () => {
    await post('over', 1, NOW - 60 * MINUTE)
    await post('open', 1, NOW - 30 * MINUTE)
    const last = await readOn(undefined, NOW)
    database.rows("DELETE FROM visit WHERE id = 'over'")
    await post('open', 2, NOW + 2 * MINUTE, [problem({ id: 'p1' })])
    await post('next', 1, NOW + 3 * MINUTE)
    const again = await readOn(last, NOW + 5 * MINUTE)
    expect(again.visits.map((x) => [x.id, x.seconds])).toEqual([
      ...[
        ['open', 20],
        ['over', 10],
        ['next', 10],
      ],
    ])
    expect(again.visits[0]).toMatchObject({
      began: NOW / MINUTE - 30,
      seen: NOW / MINUTE + 2,
      pages: { home: [1, 10] },
    })
    expect(again.cases).toHaveLength(1)
    expect(Object.keys(again.problems)).toEqual(['p1'])
    expect(again.readAt).toBe(NOW + 5 * MINUTE)
    expect(asked[0]).not.toContain('daily')
  })

  it('and all of it again on the next day', async () => {
    const last = await readOn(undefined, NOW)
    await readOn(last, NOW + 24 * 60 * MINUTE)
    expect(asked[0]).toContain('daily')
  })
})

it('reads all of a store that starts anew at times', async () => {
  await add('a', dayOf(NOW, 40))
  await readUsage({ query, now: NOW })
  database.rows('DELETE FROM visit')
  expect(idsOf(await readUsage({ query, now: NOW }))).toEqual([])
})
