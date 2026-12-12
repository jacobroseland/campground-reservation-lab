import type { Client } from 'pg'

/**
 * Running a destructive change in one transaction, and saying afterwards only
 * what we actually know.
 *
 * The honest part is the wording. "The database is unchanged" is a claim we can
 * make only after the server acknowledged a ROLLBACK and we re-read the tables.
 * If the connection dies, or a COMMIT fails in any way, we cannot know what the
 * server did, so we say so and print read-only queries for the user to run.
 */

/** Table names and row counts, e.g. ['reservations=6', 'sites=8'], sorted. */
export type Snapshot = readonly string[]

export type Outcome =
  | { kind: 'committed' }
  | {
      kind: 'rolled-back'
      /** Did the tables and row counts match the snapshot taken before? */
      check: 'matches' | 'differs' | 'unreadable'
      differences: readonly string[]
    }
  | { kind: 'not-committed-unconfirmed' }
  | { kind: 'commit-unknown' }

export interface ClassifyInput {
  /** True once we asked the server to COMMIT. */
  commitSent: boolean
  commitSucceeded: boolean
  /** The server answered our ROLLBACK without an error. */
  rollbackAcknowledged: boolean
  before: Snapshot
  /** Re-read after the rollback; null if it could not be read. */
  after: Snapshot | null
}

/** Entries present in one snapshot but not the other. */
export function snapshotDifferences(
  before: Snapshot,
  after: Snapshot,
): string[] {
  const b = new Set(before)
  const a = new Set(after)
  return [
    ...before.filter((entry) => !a.has(entry)).map((e) => `before: ${e}`),
    ...after.filter((entry) => !b.has(entry)).map((e) => `now: ${e}`),
  ]
}

/** Decides what we are entitled to say. Pure, so every case is unit-tested. */
export function classifyOutcome(input: ClassifyInput): Outcome {
  if (input.commitSent) {
    // A failed COMMIT proves nothing: an error can arrive while the commit is
    // still in flight, and a proxy can invent its own errors.
    return input.commitSucceeded
      ? { kind: 'committed' }
      : { kind: 'commit-unknown' }
  }
  if (!input.rollbackAcknowledged) return { kind: 'not-committed-unconfirmed' }
  if (input.after === null) {
    return { kind: 'rolled-back', check: 'unreadable', differences: [] }
  }
  const differences = snapshotDifferences(input.before, input.after)
  return {
    kind: 'rolled-back',
    check: differences.length === 0 ? 'matches' : 'differs',
    differences,
  }
}

export type OutcomeCommand = 'seed' | 'reset'

/** Read-only queries to run in `npm run db:psql` after an uncertain outcome. */
function inspectionSteps(
  command: OutcomeCommand,
  transactionTimestamp?: string,
): string[] {
  return [
    'Read-only checks to run in `npm run db:psql`:',
    "  SELECT pid, state, xact_start, left(query, 60) AS query FROM pg_stat_activity WHERE datname = 'campground_dev' AND pid <> pg_backend_pid();",
    ...(command === 'reset'
      ? [
          '  SELECT version, name, applied_at FROM schema_migrations ORDER BY version;',
        ]
      : ['  SELECT id, name FROM sites ORDER BY id;']),
    '  SELECT count(*) FROM sites;',
    '  SELECT count(*) FROM reservations;',
    ...(command === 'reset' && transactionTimestamp
      ? [
          `This reset's transaction timestamp was ${transactionTimestamp}. Postgres gives every statement in a transaction the same now(), so applied_at values equal to it were written by that transaction, which indicates it committed. A missing schema_migrations table, or older applied_at values with your earlier data present, indicates it did not.`,
        ]
      : []),
    'Treat these as evidence only. Row counts do not show whether the run committed or that the rows match db/seed.sql, and other sessions may have changed things.',
    `If you are unsure, change nothing until you have looked. Running db:${command} again erases whatever exists now.`,
  ]
}

/** The words for an outcome: never more than the evidence supports. */
export function describeOutcome(
  outcome: Outcome,
  command: OutcomeCommand,
  context: { transactionTimestamp?: string } = {},
): string[] {
  switch (outcome.kind) {
    case 'committed':
      return ['Committed.']
    case 'rolled-back':
      if (outcome.check === 'matches') {
        return [
          'Rolled back (confirmed by the server).',
          'Verified: the same tables and row counts as before the run (names and counts only, not full contents).',
        ]
      }
      if (outcome.check === 'differs') {
        return [
          'The server acknowledged the rollback, but the tables or row counts now differ from before the run. This is unexpected.',
          ...outcome.differences.map((d) => `  ${d}`),
          'Inspect the database before running anything else.',
        ]
      }
      return [
        'The server acknowledged the rollback, but re-reading the tables failed, so the state is not verified.',
        ...inspectionSteps(command, context.transactionTimestamp),
      ]
    case 'not-committed-unconfirmed':
      return [
        'No COMMIT was sent, so this run cannot have committed.',
        'The rollback was not confirmed. The server may take time to notice a lost session and roll it back; until then it may still hold the transaction and its locks.',
        'I have not verified the database state.',
        ...inspectionSteps(command, context.transactionTimestamp),
      ]
    case 'commit-unknown':
      return [
        'Outcome unknown. The COMMIT did not complete normally, and a failed COMMIT does not prove the transaction was rolled back.',
        'I did not retry or guess.',
        ...inspectionSteps(command, context.transactionTimestamp),
      ]
  }
}

// ---- Running the transaction ------------------------------------------------

/** The little of a database client we need, so tests can pass a fake. */
export interface Queryable {
  query(text: string): Promise<unknown>
}

export interface TransactionResult {
  outcome: Outcome
  /** What went wrong, if anything did. */
  error?: unknown
}

/**
 * BEGIN, run `work`, COMMIT. Takes a snapshot first so that, after a failure
 * and an acknowledged ROLLBACK, it can compare. A failure to take that first
 * snapshot throws: nothing has started yet.
 */
export async function runTransaction(
  client: Queryable,
  work: () => Promise<void>,
  snapshot: () => Promise<Snapshot>,
  options: { beforeCommit?: () => void } = {},
): Promise<TransactionResult> {
  const before = await snapshot()

  try {
    await client.query('BEGIN')
    await work()
  } catch (error) {
    let rollbackAcknowledged = false
    let after: Snapshot | null = null
    try {
      await client.query('ROLLBACK')
      rollbackAcknowledged = true
      after = await snapshot().catch(() => null)
    } catch {
      // The connection is likely gone; the outcome stays unconfirmed.
    }
    return {
      outcome: classifyOutcome({
        commitSent: false,
        commitSucceeded: false,
        rollbackAcknowledged,
        before,
        after,
      }),
      error,
    }
  }

  options.beforeCommit?.()
  try {
    await client.query('COMMIT')
  } catch (error) {
    return {
      outcome: classifyOutcome({
        commitSent: true,
        commitSucceeded: false,
        rollbackAcknowledged: false,
        before,
        after: null,
      }),
      error,
    }
  }
  return { outcome: { kind: 'committed' } }
}

/** Table names and exact row counts for everything in `public`. */
export async function takeSnapshot(client: Client): Promise<Snapshot> {
  const tables = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`,
  )
  const entries: string[] = []
  for (const { tablename } of tables.rows) {
    const count = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM public.${client.escapeIdentifier(tablename)}`,
    )
    entries.push(`${tablename}=${count.rows[0].n}`)
  }
  return entries.sort()
}
