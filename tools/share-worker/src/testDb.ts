import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
// @ts-expect-error TS2591: newer than the installed Node types
import { DatabaseSync } from 'node:sqlite'
import type { Database, Statement } from './store'

/** The Worker's tables in memory, answering as D1 does: a batch is one transaction */
export function openTestDb() {
  const sqlite = new DatabaseSync(':memory:')
  const migrations = join(__dirname, '../migrations')
  for (const name of readdirSync(migrations).sort())
    sqlite.exec(readFileSync(join(migrations, name), 'utf8'))
  /** How full the database says it is (bytes) */
  const filled = { size: 100_000 }
  const db: Database = {
    prepare: (sql) => {
      const bound = (values: (string | number | null)[]): Statement => ({
        bind: (...next) => bound(next),
        all: async () => ({
          results: sqlite.prepare(sql).all(...values),
          meta: { size_after: filled.size },
        }),
      })
      return bound([])
    },
    batch: async (statements) => {
      sqlite.exec('BEGIN')
      try {
        for (const statement of statements) await statement.all()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  return {
    db,
    filled,
    rows: (sql: string): Record<string, string | number | null>[] =>
      sqlite
        .prepare(sql)
        .all()
        .map((row: object) => ({ ...row })),
    run: (sql: string) => sqlite.exec(sql),
    close: () => sqlite.close(),
  }
}
