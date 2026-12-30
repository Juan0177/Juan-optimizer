import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
// @ts-expect-error TS2591: newer than the installed Node types
import { DatabaseSync } from 'node:sqlite'
import type { Database, Statement } from './store'

type Row = Record<string, string | number | null>

/** The Worker's tables in memory, answering as D1 does: a batch is one transaction */
export function openTestDb() {
  const sqlite = new DatabaseSync(':memory:')
  const migrations = join(__dirname, '../migrations')
  for (const name of readdirSync(migrations).sort())
    sqlite.exec(readFileSync(join(migrations, name), 'utf8'))
  const db: Database = {
    prepare: (sql) => {
      const bound = (values: (string | number | null)[]): Statement => ({
        bind: (...next) => bound(next),
        ...{ run: () => sqlite.prepare(sql).run(...values) },
      })
      return bound([])
    },
    batch: async (statements) => {
      sqlite.exec('BEGIN')
      try {
        for (const statement of statements)
          (statement as Statement & { run(): void }).run()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  return {
    db,
    rows: (sql: string): Row[] =>
      sqlite
        .prepare(sql)
        .all()
        .map((row: object) => ({ ...row })),
    close: () => sqlite.close(),
  }
}
