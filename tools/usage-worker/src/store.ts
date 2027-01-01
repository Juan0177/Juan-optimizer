import type { Problem, Visit } from './parse'

/** The D1 binding's calls used here (no @cloudflare/workers-types needed) */
export interface Statement {
  bind(...values: (string | number | null)[]): Statement
}
export interface Database {
  prepare(sql: string): Statement
  /** All of them or, when one fails, none */
  batch(statements: Statement[]): Promise<unknown>
}

/** What the Worker knows of a visit without the page */
export interface Where {
  day: string
  /** Now, in minutes since 1970 */
  minute: number
  site: string
  country: string
  browser: string
  os: string
  device: string
}

/** Set by a visit's first post alone */
const FIXED = ['id', 'day', 'began', 'site', 'country']

const inserted = (table: string, columns: string[]) =>
  `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`

/** Keeps a visit as its latest post tells it, whatever order the posts come in, and its errors */
export function storeVisit(
  db: Database,
  visit: Visit,
  problems: Problem[],
  { day, minute, site, country, browser, os, device }: Where
) {
  const row: Record<string, string | number | null> = {
    id: visit.id,
    day,
    began: minute,
    seen: minute,
    site,
    country,
    n: visit.n,
    version: visit.version,
    build: visit.build,
    lang: visit.lang,
    shown: visit.shown,
    translated: visit.isTranslated ? 1 : 0,
    device,
    browser,
    os,
    source: visit.source,
    had_data: visit.hadData === undefined ? null : visit.hadData ? 1 : 0,
    firsts: JSON.stringify(visit.firsts),
    steps: JSON.stringify(visit.steps),
    seconds: visit.seconds,
    pages: JSON.stringify(visit.pages),
    uses: JSON.stringify(visit.uses),
    runs: JSON.stringify(visit.runs),
  }
  const columns = Object.keys(row)
  const updated = columns
    .filter((column) => !FIXED.includes(column))
    .map((column) => `${column} = excluded.${column}`)
  return db.batch([
    db
      .prepare(
        `${inserted('visit', columns)} ON CONFLICT (id) DO UPDATE SET ${updated.join(', ')} WHERE excluded.n > visit.n`
      )
      .bind(...Object.values(row)),
    ...problems.flatMap((problem) => [
      db
        .prepare(
          `${inserted('problem', ['id', 'version', 'build', 'message', 'stack', 'components'])} ON CONFLICT (id) DO UPDATE SET components = excluded.components WHERE problem.components = '' AND excluded.components != ''`
        )
        .bind(
          problem.id,
          visit.version,
          visit.build,
          problem.message,
          problem.stack,
          problem.components
        ),
      db
        .prepare(
          `${inserted('problem_visit', ['problem', 'visit', 'day', 'kind', 'times', 'page', 'running', 'trail', 'heap', 'heap_limit', 'memory', 'cores'])} ON CONFLICT (problem, visit) DO UPDATE SET kind = excluded.kind, times = excluded.times WHERE excluded.times >= problem_visit.times`
        )
        .bind(
          problem.id,
          visit.id,
          day,
          problem.kind,
          problem.times,
          problem.page,
          JSON.stringify(problem.running),
          JSON.stringify(problem.trail),
          problem.heap ?? null,
          problem.limit ?? null,
          problem.memory ?? null,
          problem.cores ?? null
        ),
    ]),
  ])
}
