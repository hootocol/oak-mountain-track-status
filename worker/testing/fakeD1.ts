import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

const MIGRATIONS = join(import.meta.dirname, '../../migrations')

/** A migration's SQL, by its file name. */
export const migration = (file: string) =>
  readFileSync(join(MIGRATIONS, file), 'utf8')

/**
 * Just enough of D1 for the Worker's tests, on Node's own SQLite (D1 is
 * SQLite), with the real migrations applied: all of them, or only those
 * before `before` (a file name), to test a migration on the data before it.
 * `exec` runs a migration's SQL later.
 */
export function fakeD1({ before }: { before?: string } = {}): D1Database & {
  exec: (sql: string) => void
} {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql') && (before === undefined || f < before))
    .sort()) {
    db.exec(migration(file))
  }

  class Statement {
    readonly sql: string
    readonly params: SQLInputValue[]
    constructor(sql: string, params: SQLInputValue[] = []) {
      this.sql = sql
      this.params = params
    }
    bind(...params: SQLInputValue[]) {
      return new Statement(this.sql, params)
    }
    async first() {
      return db.prepare(this.sql).get(...this.params) ?? null
    }
    async all() {
      return {
        success: true,
        meta: {},
        results: db.prepare(this.sql).all(...this.params),
      }
    }
    async run() {
      const { changes, lastInsertRowid } = db
        .prepare(this.sql)
        .run(...this.params)
      return {
        success: true,
        meta: { changes, last_row_id: lastInsertRowid },
        results: [],
      }
    }
  }

  const fake = {
    prepare: (sql: string) => new Statement(sql),
    // D1 runs a batch as one transaction.
    batch: async (statements: Statement[]) => {
      // Like D1, which refuses a batch with nothing in it.
      if (statements.length === 0)
        throw new Error('No SQL statements detected.')
      db.exec('BEGIN')
      try {
        const results = []
        for (const statement of statements) {
          // Like D1, a SELECT or a RETURNING in a batch gives back its rows.
          results.push(
            /^\s*SELECT|\bRETURNING\b/i.test(statement.sql)
              ? await statement.all()
              : await statement.run(),
          )
        }
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    exec: (sql: string) => db.exec(sql),
  }
  return fake as unknown as D1Database & { exec: (sql: string) => void }
}
