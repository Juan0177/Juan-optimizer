// What the usage Worker keeps in D1, read with your own wrangler login. A day that is over does not
// change: it is read once and then kept on this machine, for as long as the Worker keeps it.
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { wrangler } from './wrangler.mjs'

const WORKERS = join(import.meta.dirname, '../..')
/** As the Worker (src/totals.ts) */
const KEPT_DAYS = 90
const RECOUNTED_DAYS = 3
/** A visit can go on past midnight: its day is over for good two days later */
const OPEN_DAYS = 2
/** Rows in one answer: some 3 MB of visits */
const PAGE = 5000

export const dayOf = (now, back = 0) =>
  new Date(now - back * 86_400_000).toISOString().slice(0, 10)

/** The last `count` days, the oldest first */
export const daysUpTo = (now, count) =>
  Array.from({ length: count }, (_, i) => dayOf(now, count - 1 - i))

/** What runs SQL statements (`;` between them) on a Worker's database: the rows of each */
export const wranglerQuery =
  (where, worker = 'usage') =>
  async (sql) => {
    const said = await wrangler(join(WORKERS, `${worker}-worker`), [
      ...['d1', 'execute', `stellar-${worker}`, where],
      ...['--json', '--command', sql],
    ])
    const answer = parsed(said.slice(said.search(/^[[{]/m)))
    if (!Array.isArray(answer))
      throw new Error('wrangler did not answer in JSON')
    return answer.map((x) => x.results)
  }

function parsed(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const quoted = (value) => `'${String(value).replaceAll("'", "''")}'`

/** All rows of several tables after a place in the order of their keys, a page of each at a time */
async function readTables(query, tables, page) {
  const rows = tables.map(() => [])
  let open = tables.map((table, i) => ({ ...table, i }))
  while (open.length) {
    const found = await query(
      open
        .map(
          ({ table, key, after, only = '1' }) =>
            `SELECT * FROM ${table} WHERE ${only} AND (${key.join(', ')}) > (${after.map(quoted).join(', ')}) ORDER BY ${key.join(', ')} LIMIT ${page}`
        )
        .join('; ')
    )
    open = open.flatMap((table, j) => {
      rows[table.i].push(...found[j])
      const last = found[j].length === page && found[j].at(-1)
      return last
        ? [{ ...table, after: table.key.map((name) => last[name]) }]
        : []
    })
  }
  return rows
}

const LISTS = ['firsts', 'steps', 'pages', 'uses', 'runs', 'running', 'trail']
/** A row with its JSON columns read */
const opened = (row) => ({
  ...row,
  ...Object.fromEntries(
    LISTS.filter((name) => name in row).map((name) => [
      name,
      JSON.parse(row[name]),
    ])
  ),
})

/** The errors that came from a day on, and what each says */
const problemTables = (since) => [
  {
    table: 'problem_visit',
    key: ['day', 'problem', 'visit'],
    after: [since, '', ''],
  },
  {
    table: 'problem',
    key: ['id'],
    after: [''],
    only: `id IN (SELECT problem FROM problem_visit WHERE day >= ${quoted(since)})`,
  },
]

/**
 * Every visit and error of the last 90 days, and the totals of all days. `cache`: the folder for
 * the days that are over; none: all is read (a test's store, which starts anew at times).
 */
export async function readUsage({
  query,
  cache,
  now = Date.now(),
  page = PAGE,
}) {
  const fileOf = (name) => join(cache, `${name}.json`)
  const kept = (name) => {
    try {
      return cache && JSON.parse(readFileSync(fileOf(name), 'utf8'))
    } catch {
      return undefined
    }
  }
  const days = daysUpTo(now, KEPT_DAYS)
  const over = days.slice(0, -OPEN_DAYS - 1)
  const byDay = new Map(over.map((day) => [day, kept(day)]))
  const since = days.find((day) => !byDay.get(day))
  const fresh = days.slice(days.indexOf(since))
  for (const day of fresh) byDay.set(day, { visits: [], cases: [] })
  const totals = kept('daily') ?? { before: '', rows: [] }

  const tables = [
    { table: 'visit', key: ['day', 'id'], after: [since, ''] },
    ...problemTables(since),
    {
      table: 'daily',
      key: ['day', 'site', 'kind', 'name'],
      after: [totals.before, '', '', ''],
    },
  ]
  const [visits, cases, texts, daily] = await readTables(query, tables, page)
  for (const row of visits) byDay.get(row.day)?.visits.push(row)
  for (const row of cases) byDay.get(row.day)?.cases.push(row)
  totals.rows.push(...daily)

  const all = [...byDay.values()]
  const inUse = new Set(all.flatMap((day) => day.cases.map((x) => x.problem)))
  const problems = Object.fromEntries(
    [...Object.values(kept('problems') ?? {}), ...texts]
      .filter(({ id }) => inUse.has(id))
      .map((row) => [row.id, row])
  )
  if (cache) {
    const keep = (name, value) =>
      writeFileSync(fileOf(name), JSON.stringify(value))
    mkdirSync(cache, { recursive: true })
    for (const day of over) if (fresh.includes(day)) keep(day, byDay.get(day))
    keep('problems', problems)
    const before = dayOf(now, RECOUNTED_DAYS + 1)
    keep('daily', {
      before,
      rows: totals.rows.filter((row) => row.day < before),
    })
    for (const name of readdirSync(cache))
      if (/^\d{4}-/.test(name) && name < days[0]) rmSync(join(cache, name))
  }
  return {
    readAt: now,
    visits: all.flatMap((day) => day.visits).map(opened),
    cases: all.flatMap((day) => day.cases).map(opened),
    problems,
    daily: totals.rows,
  }
}

/**
 * `last` (of `readUsage`) with what came since: D1's free tier counts the rows it goes through. Once
 * a day all is read again, for the days that are over and the few visits that go on for longer.
 */
export async function readNewUsage({
  query,
  cache,
  last,
  now = Date.now(),
  page = PAGE,
}) {
  if (!last || !cache || dayOf(last.readAt) !== dayOf(now))
    return readUsage({ query, cache, now, page })
  const since = dayOf(now, 1)
  const [visits, cases, texts] = await readTables(
    query,
    [
      {
        ...{ table: 'visit', key: ['day', 'id'], after: [since, ''] },
        // (two minutes of slack: posts on their way when it was read)
        only: `seen >= ${Math.floor(last.readAt / 60_000) - 2}`,
      },
      ...problemTables(since),
    ],
    page
  )
  /** The rows known, each as it is now, and the new ones */
  const joined = (known, fresh, keyOf) => [
    ...new Map(
      [...known, ...fresh.map(opened)].map((row) => [keyOf(row), row])
    ).values(),
  ]
  return {
    ...last,
    readAt: now,
    visits: joined(last.visits, visits, ({ id }) => id),
    cases: joined(last.cases, cases, (x) => `${x.problem} ${x.visit}`),
    problems: {
      ...last.problems,
      ...Object.fromEntries(texts.map((row) => [row.id, row])),
    },
  }
}
