import type { Database } from './store'

/** How long a visit's own row is kept */
const KEPT_DAYS = 90
/** Days whose totals are worked out again each night: a visit can go on past midnight */
const RECOUNTED_DAYS = 3

/** A day of the calendar (UTC) `back` days before `now` */
export const dayOf = (now: number, back = 0) =>
  new Date(now - back * 86_400_000).toISOString().slice(0, 10)

/** Rows of `daily`: a kind, its name, the visits with it, how often and the seconds */
const total = (
  kind: string,
  name: string,
  {
    from = 'visit',
    visits = 'count(*)',
    times = visits,
    seconds = '0',
  }: { from?: string; visits?: string; times?: string; seconds?: string } = {}
) =>
  `INSERT INTO daily (day, site, kind, name, visits, times, seconds)
   SELECT visit.day, visit.site, '${kind}', ${name} AS named, ${visits}, ${times}, round(${seconds})
   FROM ${from} WHERE visit.day >= ? GROUP BY visit.day, visit.site, named HAVING ${times} > 0`

const each = (column: string) => `visit, json_each(visit.${column}) AS item`
const part = (path: string) => `json_extract(item.value, '${path}')`
const some = (path: string) => `count(${part(path)})`
const sum = (path: string) => `coalesce(sum(${part(path)}), 0)`
/** The seconds the finished runs of a visit took */
const RUN_SECONDS = `sum((SELECT coalesce(sum(value), 0) FROM json_each(${part('$.seconds')})))`

const SECONDS = { seconds: 'sum(visit.seconds)' }
const PROBLEMS = {
  from: 'visit JOIN problem_visit ON problem_visit.visit = visit.id',
  visits: 'count(DISTINCT visit.id)',
  times: 'sum(problem_visit.times)',
}
const TOTALS = [
  total('visit', "''", SECONDS),
  total('data', "CASE had_data WHEN 0 THEN 'none' WHEN 1 THEN 'some' END", {
    from: '(SELECT * FROM visit WHERE had_data IS NOT NULL) AS visit',
    ...SECONDS,
  }),
  total('first', 'item.value', { from: each('firsts') }),
  total('step', 'item.value', { from: each('steps') }),
  total('page', 'item.key', {
    from: each('pages'),
    times: sum('$[0]'),
    seconds: sum('$[1]'),
  }),
  total('use', 'item.key', { from: each('uses'), times: 'sum(item.value)' }),
  total('ran', "''", {
    from: "(SELECT * FROM visit WHERE runs != '{}') AS visit",
  }),
  total('run', 'item.key', { from: each('runs'), times: sum('$.started') }),
  total('run done', 'item.key', {
    from: each('runs'),
    visits: some('$.done'),
    times: sum('$.done'),
    seconds: RUN_SECONDS,
  }),
  total('run stopped', 'item.key', {
    from: each('runs'),
    visits: some('$.stopped'),
    times: sum('$.stopped'),
  }),
  total('run failed', "item.key || ' ' || why.key", {
    from: `${each('runs')}, json_each(${part('$.failed')}) AS why`,
    times: 'sum(why.value)',
  }),
  ...[
    'lang',
    'shown',
    'country',
    'device',
    'browser',
    'os',
    'source',
    'version',
  ].map((column) => total(column, `visit.${column}`, SECONDS)),
  total('translated', 'visit.lang', {
    times: 'sum(visit.translated)',
    visits: 'sum(visit.translated)',
  }),
  total('problem', 'problem_visit.kind', PROBLEMS),
  total('broke', "''", {
    ...PROBLEMS,
    from: `${PROBLEMS.from} AND problem_visit.kind IN ('crash', 'died', 'start')`,
  }),
]

/** Works out the last days' totals, then forgets the visits that are too old */
export function countDays(db: Database, now: number) {
  const since = dayOf(now, RECOUNTED_DAYS)
  const old = dayOf(now, KEPT_DAYS)
  return db.batch([
    db.prepare('DELETE FROM daily WHERE day >= ?').bind(since),
    ...TOTALS.map((sql) => db.prepare(sql).bind(since)),
    db.prepare('DELETE FROM visit WHERE day < ?').bind(old),
    db.prepare('DELETE FROM problem_visit WHERE day < ?').bind(old),
    db.prepare(
      'DELETE FROM problem WHERE id NOT IN (SELECT problem FROM problem_visit)'
    ),
  ])
}
