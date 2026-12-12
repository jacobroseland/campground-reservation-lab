/**
 * The guard in front of destructive database commands (`db:seed`, `db:reset`).
 *
 * This file is built in slices. The first is the pure part: reading
 * DATABASE_URL strictly and refusing anything that is not obviously our local
 * development database. Nothing here touches the network, Docker or a database,
 * so every rule is unit-tested.
 *
 * Honest limit: these checks are a seatbelt against a wrong `.env`, not a
 * security boundary. Each one closes a different mistake; none is proof.
 */

import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { Client } from 'pg'
import { LOCK_KEY } from './migrate.ts'

/** The only database the dev scripts may erase. */
export const DEV_DATABASE = 'campground_dev'

// `new URL()` keeps the brackets on an IPv6 host, so '[::1]' is what it reports.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** A command was refused. `reasons` lists every problem found, not just one. */
export class GuardRefusal extends Error {
  readonly reasons: readonly string[]

  constructor(reasons: readonly string[]) {
    super(`Refusing to continue:\n${reasons.map((r) => `  - ${r}`).join('\n')}`)
    this.name = 'GuardRefusal'
    this.reasons = reasons
  }
}

/** Connection details, each checked, ready to hand to `pg` as separate fields. */
export interface DevTarget {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/**
 * Turns DATABASE_URL into a checked target, or throws a GuardRefusal.
 *
 * Why so strict: `pg` lets a URL's `?host=` or `?options=` override what the
 * URL visibly says, and falls back to PG* environment variables for any field
 * left empty. So we refuse queries and PG* variables outright, rather than try
 * to predict what they would do. We also never put the URL's text in a message,
 * because it contains the password.
 */
export function parseDevDatabaseUrl(
  raw: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
): DevTarget {
  const reasons: string[] = []

  if (env.NODE_ENV === 'production') {
    reasons.push('NODE_ENV is "production".')
  }
  // Any PG* variable (PGHOST, PGOPTIONS, PGSERVICE, ...) can silently change
  // where or how a connection is made. Even an empty one counts.
  for (const name of Object.keys(env).sort()) {
    if (/^PG[A-Z_]+$/.test(name) && env[name] !== undefined) {
      reasons.push(`The environment variable ${name} is set; unset it.`)
    }
  }

  if (!raw) {
    reasons.push('DATABASE_URL is not set.')
    throw new GuardRefusal(reasons)
  }

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    reasons.push('DATABASE_URL is not a valid URL.')
    throw new GuardRefusal(reasons)
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    reasons.push('DATABASE_URL must start with postgres:// or postgresql://.')
  }
  // Checked on the raw text, so an empty "?" or "#" is caught too.
  if (raw.includes('?') || raw.includes('#')) {
    reasons.push(
      'DATABASE_URL must not have a ?query or #fragment: they can override the host, port or options.',
    )
  }
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    reasons.push(
      'The host must be exactly localhost, 127.0.0.1 or [::1] (not a lookalike such as localhost.example.com).',
    )
  }
  if (url.port === '') {
    reasons.push('DATABASE_URL must include an explicit port.')
  }
  if (url.username === '' || url.password === '') {
    reasons.push('DATABASE_URL must include a user and a password.')
  }
  // Compared without decoding, so an encoded lookalike is refused too.
  if (url.pathname !== `/${DEV_DATABASE}`) {
    reasons.push(`The database name must be exactly ${DEV_DATABASE}.`)
  }

  let user = ''
  let password = ''
  try {
    user = decodeURIComponent(url.username)
    password = decodeURIComponent(url.password)
  } catch {
    reasons.push('The user or password in DATABASE_URL is badly encoded.')
  }

  if (reasons.length > 0) throw new GuardRefusal(reasons)

  return {
    host: url.hostname === '[::1]' ? '::1' : url.hostname,
    port: Number(url.port),
    user,
    password,
    database: DEV_DATABASE,
  }
}

// ---- Slice 2: judging what the server and Docker told us -------------------

/** The stamp our docker-init script puts on the dev database. */
export const DEV_STAMP = 'local-dev'
const STAMP_SETTING = 'campground.environment'

/** What Docker (the `docker` CLI) said about the container we think we own. */
export type DockerFacts =
  | { available: false; reason: string }
  | {
      available: true
      containerRunning: boolean
      /** The host port Docker publishes for the db container's 5432. */
      publishedPort: number | null
      /** `system_identifier` read by running psql inside the container. */
      clusterId: string | null
    }

/** Everything the guard learned from the live connection and from Docker. */
export interface ObservedFacts {
  currentDatabase: string
  currentUser: string
  /** `inet_server_addr()`; null means a Unix socket or an unknown address. */
  serverAddress: string | null
  /** `system_identifier` as seen over THIS connection. */
  connectionClusterId: string
  /** Database-level settings from the catalog (`pg_db_role_setting`). */
  databaseSettings: readonly string[] | null
  /** Objects living outside `public`, as readable names (reset only). */
  otherSchemaObjects: readonly string[]
  docker: DockerFacts
}

export type GuardCommand = 'seed' | 'reset'

/**
 * Reads our stamp out of the catalog's database settings, which look like
 * ['campground.environment=local-dev']. This comes from the catalog, not from
 * `current_setting()`, because a session option could fake the latter.
 */
export function stampFromSettings(
  settings: readonly string[] | null,
): string | null {
  const prefix = `${STAMP_SETTING}=`
  const entry = settings?.find((setting) => setting.startsWith(prefix))
  return entry ? entry.slice(prefix.length) : null
}

/**
 * True for loopback and private-network addresses. A weak check: it rules out
 * a public server, but a remote machine on a private network passes it.
 */
export function isLoopbackOrPrivate(address: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address)
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number)
    if ([a, b, c, d].some((part) => part > 255)) return false
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    )
  }
  const lower = address.toLowerCase()
  if (lower === '::1') return true
  // fc00::/7 (unique local) and fe80::/10 (link-local).
  if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
  return mapped ? isLoopbackOrPrivate(mapped[1]) : false
}

/**
 * Decides whether the facts describe our own dev database. Throws a
 * GuardRefusal listing every failed check; returns normally only if all pass.
 * Each check closes a different mistake; none is proof of identity.
 */
export function decideGuard(
  target: DevTarget,
  facts: ObservedFacts,
  command: GuardCommand,
): void {
  const reasons: string[] = []

  if (facts.currentDatabase !== DEV_DATABASE) {
    reasons.push(
      `Connected to the database "${facts.currentDatabase}", not ${DEV_DATABASE}.`,
    )
  }
  if (facts.currentUser !== target.user) {
    reasons.push(
      `Connected as "${facts.currentUser}", not the user in DATABASE_URL.`,
    )
  }

  if (facts.serverAddress === null) {
    reasons.push('The server did not report a network address.')
  } else if (!isLoopbackOrPrivate(facts.serverAddress)) {
    reasons.push(
      `The server reports the public address ${facts.serverAddress}; expected loopback or a private network.`,
    )
  }

  const stamp = stampFromSettings(facts.databaseSettings)
  if (stamp !== DEV_STAMP) {
    reasons.push(
      `The database is not stamped as ours (${STAMP_SETTING} should be "${DEV_STAMP}").`,
    )
  }

  const { docker } = facts
  if (!docker.available) {
    reasons.push(
      `Docker could not confirm the database (${docker.reason}). Destructive commands need it.`,
    )
  } else {
    if (!docker.containerRunning) {
      reasons.push('The Docker "db" container is not running.')
    }
    if (docker.publishedPort !== target.port) {
      reasons.push(
        `Docker publishes the db container on port ${docker.publishedPort ?? '(none)'}, but DATABASE_URL uses ${target.port}.`,
      )
    }
    if (docker.clusterId === null) {
      reasons.push("Could not read the Docker container's cluster ID.")
    } else if (docker.clusterId !== facts.connectionClusterId) {
      reasons.push(
        'The server you are connected to is not the one in our Docker container (cluster IDs differ).',
      )
    }
  }

  if (command === 'reset' && facts.otherSchemaObjects.length > 0) {
    const shown = facts.otherSchemaObjects.slice(0, 5).join(', ')
    const more = facts.otherSchemaObjects.length - 5
    reasons.push(
      `Objects exist outside the public schema (${shown}${more > 0 ? `, and ${more} more` : ''}); reset would not handle them. Inspect them first.`,
    )
  }

  if (reasons.length > 0) throw new GuardRefusal(reasons)
}

// ---- Slice 3: Docker facts, the connection, and the branded handle ---------

/** Runs `docker <args>` and returns its stdout. Injected so tests can fake it. */
export type DockerRunner = (args: readonly string[]) => Promise<string>

const execFileAsync = promisify(execFile)

/** The real runner: runs from the repo root so `docker compose` finds our file. */
export const runDocker: DockerRunner = async (args) => {
  const { stdout } = await execFileAsync('docker', [...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    timeout: 20_000,
  })
  return stdout
}

/**
 * Reads the host port out of `docker compose port` output such as
 * "127.0.0.1:5432" or "[::]:5432" (one line per address family). Returns null
 * unless every line names the same port.
 */
export function parsePublishedPort(output: string): number | null {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const ports = lines.map((line) => /:(\d{1,5})$/.exec(line)?.[1] ?? null)
  if (ports.length === 0 || ports.some((port) => port === null)) return null
  return new Set(ports).size === 1 ? Number(ports[0]) : null
}

/**
 * Asks Docker about the container we think we own. Any failure becomes
 * `available: false`, which the decision treats as a refusal.
 */
export async function gatherDockerFacts(
  target: DevTarget,
  run: DockerRunner,
): Promise<DockerFacts> {
  try {
    const running = await run([
      'compose',
      'ps',
      '--status',
      'running',
      '--services',
    ])
    const containerRunning = running.split('\n').some((l) => l.trim() === 'db')

    let publishedPort: number | null = null
    let clusterId: string | null = null
    if (containerRunning) {
      publishedPort = parsePublishedPort(
        await run(['compose', 'port', 'db', '5432']),
      )
      const id = (
        await run([
          'compose',
          'exec',
          '-T',
          'db',
          'psql',
          '-U',
          target.user,
          '-d',
          target.database,
          '-Atc',
          'SELECT system_identifier FROM pg_control_system()',
        ])
      ).trim()
      clusterId = /^\d+$/.test(id) ? id : null
    }
    return { available: true, containerRunning, publishedPort, clusterId }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { available: false, reason: reason.split('\n')[0] }
  }
}

declare const guardedBrand: unique symbol

/**
 * An open connection that has passed the guard and holds the shared advisory
 * lock. The brand means only this module can make one: the seed and reset
 * entry points accept this type, so they cannot be handed a plain client.
 */
export interface GuardedConnection {
  readonly [guardedBrand]: true
  readonly client: Client
  readonly target: DevTarget
  /** Releases the lock and closes the connection. Safe to call once. */
  release(): Promise<void>
}

/** Reads what the server says about itself over this connection. */
async function gatherServerFacts(client: Client) {
  const identity = await client.query<{
    db: string
    usr: string
    addr: string | null
    cluster: string
  }>(`
    SELECT current_database() AS db,
           current_user AS usr,
           host(inet_server_addr()) AS addr,
           (SELECT system_identifier::text FROM pg_control_system()) AS cluster
  `)
  // The stamp comes from the catalog: a session could fake current_setting().
  const settings = await client.query<{ setconfig: string[] }>(`
    SELECT s.setconfig
    FROM pg_db_role_setting s
    JOIN pg_database d ON d.oid = s.setdatabase
    WHERE d.datname = current_database() AND s.setrole = 0
  `)
  // A tripwire, not a dependency check: anything outside "public" that we did
  // not expect. See the comment on DROP SCHEMA in reset.
  const others = await client.query<{ name: string }>(`
    SELECT n.nspname || '.' || c.relname || ' (relation)' AS name
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname <> 'public' AND n.nspname <> 'information_schema'
      AND n.nspname NOT LIKE 'pg\\_%'
    UNION ALL
    SELECT n.nspname || '.' || p.proname || ' (function)'
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname <> 'public' AND n.nspname <> 'information_schema'
      AND n.nspname NOT LIKE 'pg\\_%'
    UNION ALL
    SELECT n.nspname || '.' || t.typname || ' (type)'
    FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typtype IN ('e', 'd', 'r', 'm')
      AND n.nspname <> 'public' AND n.nspname <> 'information_schema'
      AND n.nspname NOT LIKE 'pg\\_%'
    ORDER BY 1
  `)
  const row = identity.rows[0]
  return {
    currentDatabase: row.db,
    currentUser: row.usr,
    serverAddress: row.addr,
    connectionClusterId: row.cluster,
    databaseSettings: settings.rows[0]?.setconfig ?? null,
    otherSchemaObjects: others.rows.map((r) => r.name),
  }
}

export interface GuardDeps {
  env?: Readonly<Record<string, string | undefined>>
  docker?: DockerRunner
}

/**
 * Parses DATABASE_URL strictly, connects with explicit fields only, takes the
 * shared advisory lock, checks the facts, and only then hands back a handle.
 * On any refusal or error the connection is closed before the error escapes.
 */
export async function openGuardedConnection(
  command: GuardCommand,
  { env = process.env, docker = runDocker }: GuardDeps = {},
): Promise<GuardedConnection> {
  const target = parseDevDatabaseUrl(env.DATABASE_URL, env)

  // Explicit fields, never `connectionString`: nothing in a URL (or a PG*
  // variable) can then change where we connect. `options` is set to something
  // harmless and non-empty so PGOPTIONS can never be used as a fallback.
  const client = new Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: target.database,
    ssl: false,
    options: '-c application_name=campground-dev-script',
  })
  await client.connect()

  let locked = false
  const release = async () => {
    if (locked) {
      // If the connection already died, Postgres released the lock for us.
      await client
        .query('SELECT pg_advisory_unlock($1)', [LOCK_KEY])
        .catch(() => {})
      locked = false
    }
    await client.end()
  }

  try {
    const lock = await client.query<{ ok: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS ok',
      [LOCK_KEY],
    )
    if (!lock.rows[0].ok) {
      throw new GuardRefusal([
        'Another migration, seed or reset is running (the advisory lock is held).',
      ])
    }
    locked = true

    const server = await gatherServerFacts(client)
    const dockerFacts = await gatherDockerFacts(target, docker)
    decideGuard(target, { ...server, docker: dockerFacts }, command)
  } catch (error) {
    await release().catch(() => {})
    throw error
  }

  return { client, target, release } as GuardedConnection
}
