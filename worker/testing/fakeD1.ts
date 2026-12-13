import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

const MIGRATIONS = join(import.meta.dirname, '../../migrations')

/**
 * Just enough of D1 for the Worker's tests, on Node's own SQLite (D1 is
 * SQLite), with the real migrations applied.
 */
export function fakeD1(): D1Database {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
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
  }
  return fake as unknown as D1Database
}
