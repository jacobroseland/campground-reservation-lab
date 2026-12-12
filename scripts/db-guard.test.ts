import { describe, expect, it } from 'vitest'
import {
  decideGuard,
  gatherDockerFacts,
  GuardRefusal,
  isLoopbackOrPrivate,
  parseDevDatabaseUrl,
  parsePublishedPort,
  stampFromSettings,
  type ObservedFacts,
} from './db-guard.ts'

const GOOD = 'postgres://campground:secret@127.0.0.1:5432/campground_dev'

/** Runs the parser and returns the refusal reasons ([] if it accepted). */
function reasonsFor(
  raw: string | undefined,
  env: Record<string, string | undefined> = {},
): string[] {
  try {
    parseDevDatabaseUrl(raw, env)
    return []
  } catch (error) {
    if (error instanceof GuardRefusal) return [...error.reasons]
    throw error
  }
}

describe('parseDevDatabaseUrl: accepts our local dev database', () => {
  it('returns explicit fields', () => {
    expect(parseDevDatabaseUrl(GOOD, {})).toEqual({
      host: '127.0.0.1',
      port: 5432,
      user: 'campground',
      password: 'secret',
      database: 'campground_dev',
    })
  })

  it.each([
    ['localhost', 'postgres://u:p@localhost:5432/campground_dev', 'localhost'],
    ['IPv6 loopback', 'postgres://u:p@[::1]:5432/campground_dev', '::1'],
    [
      'the postgresql:// spelling',
      'postgresql://u:p@127.0.0.1:5432/campground_dev',
      '127.0.0.1',
    ],
  ])('accepts %s', (_name, url, host) => {
    expect(parseDevDatabaseUrl(url, {}).host).toBe(host)
  })

  it('decodes a percent-encoded password', () => {
    const url = 'postgres://u:p%40ss%3A1@127.0.0.1:5432/campground_dev'
    expect(parseDevDatabaseUrl(url, {}).password).toBe('p@ss:1')
  })

  it('ignores unrelated environment variables', () => {
    expect(reasonsFor(GOOD, { NODE_ENV: 'development', PATH: '/bin' })).toEqual(
      [],
    )
  })
})

describe('parseDevDatabaseUrl: refuses, one cause at a time', () => {
  it.each([
    ['a remote host', 'postgres://u:p@db.example.com:5432/campground_dev'],
    [
      'a lookalike host',
      'postgres://u:p@localhost.evil.com:5432/campground_dev',
    ],
    [
      'userinfo that spells localhost',
      'postgres://localhost@evil.com:5432/campground_dev',
    ],
    [
      'an encoded lookalike host',
      'postgres://u:p@%6Cocalhost:5432/campground_dev',
    ],
    [
      'a list of hosts',
      'postgres://u:p@localhost,evil.com:5432/campground_dev',
    ],
    [
      'a private network address',
      'postgres://u:p@10.0.0.5:5432/campground_dev',
    ],
  ])('refuses %s', (_name, url) => {
    expect(reasonsFor(url).join(' ')).toMatch(/host must be exactly/)
  })

  it.each([
    ['another database', 'postgres://u:p@127.0.0.1:5432/campground_test'],
    ['a longer name', 'postgres://u:p@127.0.0.1:5432/campground_dev2'],
    ['a different case', 'postgres://u:p@127.0.0.1:5432/Campground_Dev'],
    ['an encoded name', 'postgres://u:p@127.0.0.1:5432/campground%5Fdev'],
    ['a nested path', 'postgres://u:p@127.0.0.1:5432/campground_dev/extra'],
    ['no database', 'postgres://u:p@127.0.0.1:5432'],
  ])('refuses %s', (_name, url) => {
    expect(reasonsFor(url).join(' ')).toMatch(/database name must be exactly/)
  })

  it.each([
    ['?host=', `${GOOD}?host=db.example.com`],
    ['?options= (could fake session settings)', `${GOOD}?options=-c%20x%3Dy`],
    ['?sslmode=', `${GOOD}?sslmode=disable`],
    ['an empty ?', `${GOOD}?`],
    ['a #fragment', `${GOOD}#frag`],
  ])('refuses %s', (_name, url) => {
    expect(reasonsFor(url).join(' ')).toMatch(/\?query or #fragment/)
  })

  it('refuses a missing port', () => {
    const url = 'postgres://u:p@127.0.0.1/campground_dev'
    expect(reasonsFor(url).join(' ')).toMatch(/explicit port/)
  })

  it.each([
    ['no password', 'postgres://u@127.0.0.1:5432/campground_dev'],
    ['no user', 'postgres://:p@127.0.0.1:5432/campground_dev'],
    ['neither', 'postgres://127.0.0.1:5432/campground_dev'],
  ])('refuses %s', (_name, url) => {
    expect(reasonsFor(url).join(' ')).toMatch(/user and a password/)
  })

  it('refuses a different protocol', () => {
    const url = 'mysql://u:p@127.0.0.1:5432/campground_dev'
    expect(reasonsFor(url).join(' ')).toMatch(/postgres:\/\//)
  })

  it('refuses badly encoded credentials', () => {
    const url = 'postgres://u:%E0%A4%A@127.0.0.1:5432/campground_dev'
    expect(reasonsFor(url).join(' ')).toMatch(/badly encoded/)
  })

  it.each([undefined, ''])('refuses a missing DATABASE_URL (%j)', (raw) => {
    expect(reasonsFor(raw)).toEqual(['DATABASE_URL is not set.'])
  })

  it('refuses text that is not a URL', () => {
    expect(reasonsFor('not a url')).toEqual([
      'DATABASE_URL is not a valid URL.',
    ])
  })
})

describe('parseDevDatabaseUrl: environment', () => {
  it('refuses NODE_ENV=production even with a perfect URL', () => {
    expect(reasonsFor(GOOD, { NODE_ENV: 'production' })).toEqual([
      'NODE_ENV is "production".',
    ])
  })

  it.each(['PGHOST', 'PGPORT', 'PGOPTIONS', 'PGSERVICE', 'PGSSLMODE'])(
    'refuses %s being set, even with a perfect URL',
    (name) => {
      expect(reasonsFor(GOOD, { [name]: 'x' })).toEqual([
        `The environment variable ${name} is set; unset it.`,
      ])
    },
  )

  it('counts an empty PG variable as set', () => {
    expect(reasonsFor(GOOD, { PGOPTIONS: '' })).toHaveLength(1)
  })

  it('reports every problem at once', () => {
    const reasons = reasonsFor(
      'postgres://u:p@db.example.com:5432/campground_test',
      { NODE_ENV: 'production', PGHOST: 'x' },
    )
    expect(reasons).toHaveLength(4)
  })

  it('never puts the URL or password in the message', () => {
    try {
      parseDevDatabaseUrl('postgres://u:hunter2@db.example.com:5432/x', {})
      expect.unreachable()
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2')
      expect((error as Error).message).not.toContain('db.example.com')
    }
  })
})

// ---- Slice 2 ---------------------------------------------------------------

const TARGET = parseDevDatabaseUrl(GOOD, {})

const GOOD_FACTS: ObservedFacts = {
  currentDatabase: 'campground_dev',
  currentUser: 'campground',
  serverAddress: '192.168.107.2',
  connectionClusterId: '7612345678901234567',
  databaseSettings: ['campground.environment=local-dev'],
  otherSchemaObjects: [],
  docker: {
    available: true,
    containerRunning: true,
    publishedPort: 5432,
    clusterId: '7612345678901234567',
  },
}

function decisionReasons(
  changes: Partial<ObservedFacts>,
  command: 'seed' | 'reset' = 'reset',
): string[] {
  try {
    decideGuard(TARGET, { ...GOOD_FACTS, ...changes }, command)
    return []
  } catch (error) {
    if (error instanceof GuardRefusal) return [...error.reasons]
    throw error
  }
}

describe('stampFromSettings', () => {
  it('reads our setting out of the catalog list', () => {
    expect(
      stampFromSettings(['search_path=x', 'campground.environment=local-dev']),
    ).toBe('local-dev')
  })

  it.each([null, [], ['search_path=x'], ['campground.environment']])(
    'returns null when it is absent (%j)',
    (settings) => {
      expect(stampFromSettings(settings)).toBeNull()
    },
  )
})

describe('isLoopbackOrPrivate', () => {
  it.each([
    '127.0.0.1',
    '127.5.5.5',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.107.2',
    '::1',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:192.168.1.5',
  ])('accepts %s', (address) => {
    expect(isLoopbackOrPrivate(address)).toBe(true)
  })

  it.each([
    '8.8.8.8',
    '172.15.0.1',
    '172.32.0.1',
    '192.169.0.1',
    '100.64.0.1',
    '300.1.1.1',
    '2001:db8::1',
    '::ffff:8.8.8.8',
    'localhost',
    '',
  ])('refuses %s', (address) => {
    expect(isLoopbackOrPrivate(address)).toBe(false)
  })
})

describe('decideGuard', () => {
  it('passes when every fact matches', () => {
    expect(decisionReasons({})).toEqual([])
  })

  it('refuses a different database', () => {
    expect(decisionReasons({ currentDatabase: 'postgres' }).join(' ')).toMatch(
      /not campground_dev/,
    )
  })

  it('refuses a different user', () => {
    expect(decisionReasons({ currentUser: 'someone' }).join(' ')).toMatch(
      /not the user in DATABASE_URL/,
    )
  })

  it('refuses a public server address', () => {
    expect(decisionReasons({ serverAddress: '8.8.8.8' }).join(' ')).toMatch(
      /public address 8\.8\.8\.8/,
    )
  })

  it('refuses an unknown server address', () => {
    expect(decisionReasons({ serverAddress: null }).join(' ')).toMatch(
      /did not report a network address/,
    )
  })

  it.each([null, [], ['campground.environment=local-test']])(
    'refuses a missing or wrong stamp (%j)',
    (databaseSettings) => {
      expect(decisionReasons({ databaseSettings }).join(' ')).toMatch(
        /not stamped as ours/,
      )
    },
  )

  it('refuses when Docker is unavailable', () => {
    const reasons = decisionReasons({
      docker: { available: false, reason: 'docker: command not found' },
    })
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toMatch(/Docker could not confirm/)
  })

  it('refuses when the container is not running', () => {
    const docker = { ...GOOD_FACTS.docker, containerRunning: false }
    expect(decisionReasons({ docker }).join(' ')).toMatch(/not running/)
  })

  it.each([5433, null])(
    'refuses Docker publishing port %s',
    (publishedPort) => {
      const docker = { ...GOOD_FACTS.docker, publishedPort }
      expect(decisionReasons({ docker }).join(' ')).toMatch(/publishes the db/)
    },
  )

  it('refuses an unreadable container cluster ID', () => {
    const docker = { ...GOOD_FACTS.docker, clusterId: null }
    expect(decisionReasons({ docker }).join(' ')).toMatch(/cluster ID/)
  })

  it('refuses a look-alike: right name and stamp, different cluster', () => {
    const reasons = decisionReasons({ connectionClusterId: '999' })
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toMatch(/cluster IDs differ/)
  })

  it('refuses a stamp-forging look-alike on another port', () => {
    const docker = { ...GOOD_FACTS.docker, publishedPort: 5432 }
    const target = { ...TARGET, port: 5433 }
    expect(() =>
      decideGuard(
        target,
        { ...GOOD_FACTS, docker, connectionClusterId: '999' },
        'seed',
      ),
    ).toThrow(/publishes the db container on port 5432/)
  })

  it('reset refuses objects outside public; seed does not care', () => {
    const otherSchemaObjects = ['audit.log (table)']
    expect(decisionReasons({ otherSchemaObjects }, 'reset').join(' ')).toMatch(
      /outside the public schema/,
    )
    expect(decisionReasons({ otherSchemaObjects }, 'seed')).toEqual([])
  })

  it('names at most five foreign objects', () => {
    const otherSchemaObjects = Array.from({ length: 8 }, (_, i) => `o${i}`)
    expect(decisionReasons({ otherSchemaObjects }).join(' ')).toMatch(
      /o4, and 3 more/,
    )
  })

  it('reports every failed check at once', () => {
    const reasons = decisionReasons({
      currentDatabase: 'postgres',
      serverAddress: '8.8.8.8',
      databaseSettings: null,
    })
    expect(reasons).toHaveLength(3)
  })
})

// ---- Slice 3: Docker facts (with a fake runner; no Docker needed) ----------

describe('parsePublishedPort', () => {
  it.each([
    ['127.0.0.1:5432\n', 5432],
    ['0.0.0.0:5433', 5433],
    ['0.0.0.0:5432\n[::]:5432\n', 5432],
  ])('reads %j', (output, port) => {
    expect(parsePublishedPort(output)).toBe(port)
  })

  it.each([
    [''],
    ['\n'],
    ['no port here'],
    ['0.0.0.0:5432\n[::]:5433'],
    ['127.0.0.1:'],
  ])('returns null for %j', (output) => {
    expect(parsePublishedPort(output)).toBeNull()
  })
})

describe('gatherDockerFacts', () => {
  /** A fake `docker` that answers by the command it was asked. */
  function fakeDocker(answers: { ps?: string; port?: string; id?: string }) {
    const calls: string[][] = []
    const run = async (args: readonly string[]) => {
      calls.push([...args])
      if (args.includes('ps')) return answers.ps ?? 'db\n'
      if (args.includes('port')) return answers.port ?? '127.0.0.1:5432\n'
      if (args.includes('exec')) return answers.id ?? '7612345678901234567\n'
      throw new Error(`unexpected: ${args.join(' ')}`)
    }
    return { run, calls }
  }

  it('reports a running container, its port and cluster ID', async () => {
    const { run } = fakeDocker({})
    expect(await gatherDockerFacts(TARGET, run)).toEqual({
      available: true,
      containerRunning: true,
      publishedPort: 5432,
      clusterId: '7612345678901234567',
    })
  })

  it('does not ask for a port or ID when the container is not running', async () => {
    const { run, calls } = fakeDocker({ ps: '' })
    expect(await gatherDockerFacts(TARGET, run)).toEqual({
      available: true,
      containerRunning: false,
      publishedPort: null,
      clusterId: null,
    })
    expect(calls).toHaveLength(1)
  })

  it('treats an unreadable cluster ID as missing', async () => {
    const { run } = fakeDocker({ id: 'ERROR: something\n' })
    const facts = await gatherDockerFacts(TARGET, run)
    expect(facts).toMatchObject({ available: true, clusterId: null })
  })

  it('reports Docker as unavailable when the command fails', async () => {
    const run = async () => {
      throw new Error('spawn docker ENOENT\nmore detail')
    }
    expect(await gatherDockerFacts(TARGET, run)).toEqual({
      available: false,
      reason: 'spawn docker ENOENT',
    })
  })

  it('passes the user and database from the checked target, never from env', async () => {
    const { run, calls } = fakeDocker({})
    await gatherDockerFacts(TARGET, run)
    const exec = calls.find((args) => args.includes('exec'))!
    expect(exec).toContain('campground')
    expect(exec).toContain('campground_dev')
  })
})
