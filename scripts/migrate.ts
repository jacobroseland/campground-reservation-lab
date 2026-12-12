import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Client, DatabaseError } from 'pg'

/**
 * A small forward-only migration runner.
 *
 * Migrations are numbered `.sql` files (`001_create_sites.sql`). Each one runs
 * once, in order, inside its own transaction. What has run is recorded in the
 * `schema_migrations` table, with a checksum of the file as it was applied.
 */

// An arbitrary number that identifies "the migration lock" to Postgres. Any
// session holding it makes other runners fail fast instead of colliding.
export const LOCK_KEY = 4_721_001

const MIGRATION_FILE = /^(\d{3,})_[a-z0-9_]+\.sql$/

export class MigrationError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'MigrationError'
  }
}

export interface MigrationFile {
  /** The number in the filename, e.g. '001'. Unique and ordered. */
  version: string
  filename: string
  sql: string
  checksum: string
}

// ---- Pure functions: no database, no disk. Unit-tested. --------------------

export function checksumOf(sql: string): string {
  return createHash('sha256').update(sql).digest('hex')
}

/** Validates names, rejects duplicate numbers, and sorts by version. */
export function parseMigrationFiles(
  files: readonly { filename: string; sql: string }[],
): MigrationFile[] {
  const parsed = files.map(({ filename, sql }) => {
    const match = MIGRATION_FILE.exec(filename)
    if (!match) {
      throw new MigrationError(
        `"${filename}" is not a valid migration name. Use 001_lower_snake_case.sql.`,
      )
    }
    return { version: match[1], filename, sql, checksum: checksumOf(sql) }
  })

  const seen = new Map<string, string>()
  for (const file of parsed) {
    const other = seen.get(file.version)
    if (other) {
      throw new MigrationError(
        `Two migrations share the number ${file.version}: ${other} and ${file.filename}.`,
      )
    }
    seen.set(file.version, file.filename)
  }

  // Numeric comparison, so '1000' sorts after '999'.
  return parsed.sort((a, b) => Number(a.version) - Number(b.version))
}

/**
 * Compares the files on disk with what the database says was applied, and
 * returns what still has to run. Refuses (throws) when history was rewritten.
 */
export function planMigrations(
  files: readonly MigrationFile[],
  applied: ReadonlyMap<string, string>, // version -> checksum when applied
): MigrationFile[] {
  const onDisk = new Map(files.map((file) => [file.version, file]))

  for (const [version, checksum] of applied) {
    const file = onDisk.get(version)
    if (!file) {
      throw new MigrationError(
        `Migration ${version} was applied but its file is missing. Restore it.`,
      )
    }
    if (file.checksum !== checksum) {
      throw new MigrationError(
        `${file.filename} was changed after it was applied. ` +
          'Do not edit applied migrations; add a new one instead.',
      )
    }
  }

  const pending = files.filter((file) => !applied.has(file.version))

  const lastApplied = Math.max(-1, ...[...applied.keys()].map(Number))
  const outOfOrder = pending.find((file) => Number(file.version) < lastApplied)
  if (outOfOrder) {
    throw new MigrationError(
      `${outOfOrder.filename} is older than an already-applied migration. ` +
        'Give it a number higher than the latest applied one.',
    )
  }
  return pending
}

/** A readable one-line summary of a Postgres (or other) error. */
export function describeError(error: unknown): string {
  if (error instanceof DatabaseError) {
    const parts = [error.message, `SQLSTATE ${error.code}`]
    if (error.position) parts.push(`at character ${error.position}`)
    if (error.detail) parts.push(error.detail)
    if (error.hint) parts.push(`hint: ${error.hint}`)
    return parts.join(' | ')
  }
  return error instanceof Error ? error.message : String(error)
}

// ---- I/O: files and a database connection. ---------------------------------

export async function readMigrationFiles(
  dir: string,
): Promise<MigrationFile[]> {
  const filenames = (await readdir(dir)).filter((name) => name.endsWith('.sql'))
  const files = await Promise.all(
    filenames.map(async (filename) => ({
      filename,
      sql: await readFile(path.join(dir, filename), 'utf8'),
    })),
  )
  return parseMigrationFiles(files)
}

export interface RunOptions {
  connectionString: string
  dir: string
  log?: (message: string) => void
}

/** Applies pending migrations. Returns the filenames it applied. */
export async function runMigrations({
  connectionString,
  dir,
  log = () => {},
}: RunOptions): Promise<string[]> {
  const files = await readMigrationFiles(dir)

  // One dedicated connection: the advisory lock belongs to this session.
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const lock = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS locked',
      [LOCK_KEY],
    )
    if (!lock.rows[0].locked) {
      throw new MigrationError(
        'Another migration run is in progress (advisory lock is held). Try again when it finishes.',
      )
    }
    try {
      return await applyPending(client, files, log)
    } finally {
      // If the connection already died, Postgres released the lock for us.
      await client
        .query('SELECT pg_advisory_unlock($1)', [LOCK_KEY])
        .catch(() => {})
    }
  } finally {
    await client.end()
  }
}

/**
 * 'own-transactions': each file runs in its own transaction (db:migrate).
 * 'caller-transaction': the caller already opened one and will commit it
 * (db:reset), so no BEGIN, COMMIT or ROLLBACK is issued here and a failure
 * simply propagates.
 */
export type TransactionMode = 'own-transactions' | 'caller-transaction'

export async function applyPending(
  client: Client,
  files: readonly MigrationFile[],
  log: (message: string) => void,
  mode: TransactionMode = 'own-transactions',
): Promise<string[]> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    text        PRIMARY KEY,
      name       text        NOT NULL,
      checksum   text        NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)

  const { rows } = await client.query<{ version: string; checksum: string }>(
    'SELECT version, checksum FROM schema_migrations',
  )
  const pending = planMigrations(
    files,
    new Map(rows.map((row) => [row.version, row.checksum])),
  )

  const runOne = async (migration: MigrationFile) => {
    // No parameters, so Postgres' "simple query" mode is used, which allows
    // a file with many statements. (Files must not contain BEGIN/COMMIT.)
    await client.query(migration.sql)
    await client.query(
      'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
      [migration.version, migration.filename, migration.checksum],
    )
  }

  const applied: string[] = []
  for (const migration of pending) {
    if (mode === 'caller-transaction') {
      try {
        await runOne(migration)
      } catch (error) {
        throw new MigrationError(
          `${migration.filename} failed: ${describeError(error)}`,
          { cause: error },
        )
      }
    } else {
      try {
        await client.query('BEGIN')
        await runOne(migration)
        await client.query('COMMIT')
      } catch (error) {
        // Undo everything this file did. Earlier migrations stay applied.
        await client.query('ROLLBACK').catch(() => {})
        throw new MigrationError(
          `${migration.filename} failed and was rolled back: ${describeError(error)}`,
          { cause: error },
        )
      }
    }
    log(`applied ${migration.filename}`)
    applied.push(migration.filename)
  }
  return applied
}

// ---- Command line ----------------------------------------------------------

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    console.error(
      'DATABASE_URL is not set. Copy .env.example to .env (see docker-compose.yml).',
    )
    process.exitCode = 1
    return
  }

  // Show where we are connecting, never the password.
  const url = new URL(connectionString)
  console.log(`Migrating ${url.hostname}:${url.port}${url.pathname}`)

  try {
    const applied = await runMigrations({
      connectionString,
      dir: path.resolve(import.meta.dirname, '../db/migrations'),
      log: console.log,
    })
    console.log(
      applied.length === 0
        ? 'Nothing to apply: database is up to date.'
        : `Done: ${applied.length} migration(s) applied.`,
    )
  } catch (error) {
    console.error(describeError(error))
    process.exitCode = 1
  }
}

if (import.meta.main) await main()
