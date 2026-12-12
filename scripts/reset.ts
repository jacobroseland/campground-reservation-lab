import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'
import type { Client } from 'pg'
import {
  DEV_DATABASE,
  openGuardedConnection,
  type DevTarget,
  type GuardedConnection,
} from './db-guard.ts'
import {
  describeOutcome,
  runTransaction,
  takeSnapshot,
  type Snapshot,
  type TransactionResult,
} from './db-outcome.ts'
import {
  applyPending,
  describeError,
  readMigrationFiles,
  type MigrationFile,
} from './migrate.ts'

/**
 * `npm run db:reset`: rebuilds campground_dev from nothing.
 *
 * DESTRUCTIVE. It runs `DROP SCHEMA public CASCADE`, runs every migration,
 * and loads db/seed.sql, all in ONE transaction. Either everything happens or
 * (after a failure with a confirmed rollback) nothing does. It does not touch
 * the dev stamp, the `postgres` database, other databases, or the Docker
 * volume itself.
 */

// ---- Pure pieces (unit-tested) ---------------------------------------------

/** What we can easily list about the database before wiping it. */
export interface KnownContents {
  tables: Snapshot // 'sites=8', 'reservations=6', ...
  views: readonly string[]
  extensions: readonly string[]
}

/**
 * The warning shown before the confirmation prompt. It is deliberately honest
 * about its limits: the list is what we can look up, not everything.
 */
export function warningLines(
  target: Pick<DevTarget, 'host' | 'port' | 'database'>,
  contents: KnownContents,
): string[] {
  const list = (items: readonly string[]) =>
    items.length === 0 ? '(none)' : items.join(', ')
  return [
    `About to RESET ${target.host}:${target.port}/${target.database}.`,
    '',
    'This runs DROP SCHEMA public CASCADE. It removes everything in the public',
    'schema, and CASCADE can also remove objects outside public that depend on',
    'it. It then re-runs every migration and reloads db/seed.sql.',
    '',
    'Known contents of public right now:',
    `  tables (exact row counts): ${list(contents.tables)}`,
    `  views and materialized views: ${list(contents.views)}`,
    `  installed extensions: ${list(contents.extensions)}`,
    'Not exhaustive: functions, types, sequences and dependents in other schemas',
    'are not listed.',
    '',
    'It does not touch the dev stamp, other databases, or the Docker volume.',
  ]
}

/** Exact match only: no trimming, no case folding. */
export function confirmationAccepted(typed: string): boolean {
  return typed === DEV_DATABASE
}

export class ConfirmationRefused extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfirmationRefused'
  }
}

/**
 * Asks the user to type the database name. Refuses outright when there is no
 * terminal to ask: there is no --yes flag, on purpose.
 */
export async function confirmReset(
  ask: ((question: string) => Promise<string>) | null,
): Promise<void> {
  if (ask === null) {
    throw new ConfirmationRefused(
      'db:reset needs a person at a terminal to type the database name, and there is none. Nothing was changed.',
    )
  }
  const typed = await ask(`Type ${DEV_DATABASE} to continue: `)
  if (!confirmationAccepted(typed)) {
    throw new ConfirmationRefused('Not confirmed. Nothing was changed.')
  }
}

// ---- Reading the database ---------------------------------------------------

export async function readKnownContents(
  client: Client,
): Promise<KnownContents> {
  const views = await client.query<{ name: string }>(`
    SELECT viewname AS name FROM pg_views WHERE schemaname = 'public'
    UNION ALL
    SELECT matviewname FROM pg_matviews WHERE schemaname = 'public'
    ORDER BY 1
  `)
  const extensions = await client.query<{ name: string }>(
    `SELECT extname AS name FROM pg_extension WHERE extname <> 'plpgsql' ORDER BY 1`,
  )
  return {
    tables: await takeSnapshot(client),
    views: views.rows.map((row) => row.name),
    extensions: extensions.rows.map((row) => row.name),
  }
}

// ---- The destructive part ---------------------------------------------------

export interface ResetInputs {
  migrations: readonly MigrationFile[]
  seedSql: string
  log: (line: string) => void
}

export interface ResetResult extends TransactionResult {
  /** `transaction_timestamp()` of the reset's transaction, once it began. */
  transactionTimestamp?: string
}

/**
 * The inner step: takes a plain connection so tests can point it at a
 * disposable database. Nothing here checks the target; only `runReset` does.
 */
export async function resetWith(
  client: Client,
  { migrations, seedSql, log }: ResetInputs,
): Promise<ResetResult> {
  let transactionTimestamp: string | undefined

  const result = await runTransaction(
    client,
    async () => {
      // Every statement in a transaction shares this timestamp. Printed now,
      // so that after an uncertain outcome it can be matched against the
      // applied_at column of the rows this transaction wrote.
      const ts = await client.query<{ ts: string }>(
        'SELECT transaction_timestamp()::text AS ts',
      )
      transactionTimestamp = ts.rows[0].ts
      log(`Transaction started at ${transactionTimestamp}`)

      await client.query('DROP SCHEMA public CASCADE')
      await client.query('CREATE SCHEMA public')
      // The caller (this transaction) owns BEGIN and COMMIT.
      await applyPending(client, migrations, log, 'caller-transaction')
      await client.query(seedSql)
    },
    () => takeSnapshot(client),
    { beforeCommit: () => log('Sending COMMIT...') },
  )
  return { ...result, transactionTimestamp }
}

export interface RunResetDeps {
  seedSql: string
  migrationsDir: string
  /** null = no terminal to ask on, which makes reset refuse. */
  ask: ((question: string) => Promise<string>) | null
  log?: (line: string) => void
}

/** The guarded entry point: only a connection that passed the guard fits. */
export async function runReset(
  connection: GuardedConnection,
  { seedSql, migrationsDir, ask, log = console.log }: RunResetDeps,
): Promise<ResetResult | null> {
  const { client, target } = connection
  const migrations = await readMigrationFiles(migrationsDir)

  const contents = await readKnownContents(client)
  for (const line of warningLines(target, contents)) log(line)
  log('')
  try {
    await confirmReset(ask)
  } catch (error) {
    if (error instanceof ConfirmationRefused) {
      log(error.message)
      return null
    }
    throw error
  }

  const result = await resetWith(client, { migrations, seedSql, log })
  for (const line of describeOutcome(result.outcome, 'reset', {
    transactionTimestamp: result.transactionTimestamp,
  })) {
    log(line)
  }
  if (result.error) log(`Cause: ${describeError(result.error)}`)

  if (result.outcome.kind === 'committed') {
    const after = await takeSnapshot(client)
    log(`Now: ${after.join(', ')}`)
  }
  return result
}

async function main() {
  const root = path.resolve(import.meta.dirname, '..')
  const seedSql = await readFile(path.join(root, 'db/seed.sql'), 'utf8')

  // The guard comes first: the prompt appears only for a verified target.
  const connection = await openGuardedConnection('reset')
  const rl = process.stdin.isTTY
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null
  try {
    const result = await runReset(connection, {
      seedSql,
      migrationsDir: path.join(root, 'db/migrations'),
      ask: rl ? (question) => rl.question(question) : null,
    })
    if (result?.outcome.kind !== 'committed') process.exitCode = 1
  } finally {
    rl?.close()
    await connection.release().catch(() => {})
  }
}

if (import.meta.main) {
  try {
    await main()
  } catch (error) {
    console.error(describeError(error))
    process.exitCode = 1
  }
}
