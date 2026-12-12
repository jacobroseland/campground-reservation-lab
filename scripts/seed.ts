import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Client } from 'pg'
import { openGuardedConnection, type GuardedConnection } from './db-guard.ts'
import {
  describeOutcome,
  runTransaction,
  takeSnapshot,
  type TransactionResult,
} from './db-outcome.ts'
import { describeError } from './migrate.ts'

/**
 * `npm run db:seed`: replaces the rows in `sites` and `reservations` with the
 * sample data in db/seed.sql.
 *
 * DESTRUCTIVE: it deletes every row in those two tables, including rows added
 * by hand. It touches no other table. TRUNCATE has no CASCADE on purpose: if
 * any other table references these, Postgres refuses and nothing changes,
 * where CASCADE would silently empty that table too.
 */

/**
 * The inner step: takes a plain connection so tests can point it at a
 * disposable database. Nothing here checks the target; only `runSeed` does.
 */
export async function seedWith(
  client: Client,
  seedSql: string,
): Promise<TransactionResult> {
  return runTransaction(
    client,
    async () => {
      await client.query('TRUNCATE sites, reservations RESTART IDENTITY')
      // No parameters, so the simple-query protocol allows several statements.
      await client.query(seedSql)
    },
    () => takeSnapshot(client),
  )
}

/** The guarded entry point: only a connection that passed the guard fits. */
export async function runSeed(
  connection: GuardedConnection,
  seedSql: string,
  log: (line: string) => void = console.log,
): Promise<TransactionResult> {
  const { client, target } = connection
  const before = await takeSnapshot(client)
  const count = (table: string) =>
    before.find((entry) => entry.startsWith(`${table}=`))?.split('=')[1] ?? '?'

  log(`Seeding ${target.host}:${target.port}/${target.database}`)
  log(
    `This DELETES all ${count('sites')} rows in sites and all ${count('reservations')} rows in reservations (hand-added rows included),`,
  )
  log('then loads the sample data from db/seed.sql. No other table is touched.')

  const result = await seedWith(client, seedSql)
  for (const line of describeOutcome(result.outcome, 'seed')) log(line)
  if (result.error) log(`Cause: ${describeError(result.error)}`)

  if (result.outcome.kind === 'committed') {
    const after = await takeSnapshot(client)
    log(
      `Now: ${after.filter((e) => /^(sites|reservations)=/.test(e)).join(', ')}`,
    )
  }
  return result
}

async function main() {
  const seedSql = await readFile(
    path.resolve(import.meta.dirname, '../db/seed.sql'),
    'utf8',
  )
  const connection = await openGuardedConnection('seed')
  try {
    const { outcome } = await runSeed(connection, seedSql)
    if (outcome.kind !== 'committed') process.exitCode = 1
  } finally {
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
