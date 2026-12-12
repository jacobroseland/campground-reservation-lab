import { describe, expect, it } from 'vitest'
import {
  classifyOutcome,
  describeOutcome,
  runTransaction,
  snapshotDifferences,
  type ClassifyInput,
  type Outcome,
  type Snapshot,
} from './db-outcome.ts'

const BEFORE: Snapshot = ['reservations=6', 'sites=8']

function classify(changes: Partial<ClassifyInput>): Outcome {
  return classifyOutcome({
    commitSent: false,
    commitSucceeded: false,
    rollbackAcknowledged: false,
    before: BEFORE,
    after: null,
    ...changes,
  })
}

describe('snapshotDifferences', () => {
  it('is empty for equal snapshots', () => {
    expect(snapshotDifferences(BEFORE, ['reservations=6', 'sites=8'])).toEqual(
      [],
    )
  })

  it('lists what changed on both sides', () => {
    expect(snapshotDifferences(BEFORE, ['reservations=6', 'sites=0'])).toEqual([
      'before: sites=8',
      'now: sites=0',
    ])
  })

  it('notices a table that appeared or vanished', () => {
    expect(snapshotDifferences(BEFORE, ['sites=8'])).toEqual([
      'before: reservations=6',
    ])
    expect(snapshotDifferences(['sites=8'], BEFORE)).toEqual([
      'now: reservations=6',
    ])
  })
})

describe('classifyOutcome', () => {
  it('committed: COMMIT was sent and succeeded', () => {
    expect(classify({ commitSent: true, commitSucceeded: true })).toEqual({
      kind: 'committed',
    })
  })

  it('a failed COMMIT is unknown, whatever else we saw', () => {
    // Even an acknowledged rollback and a matching snapshot do not override it.
    expect(
      classify({
        commitSent: true,
        commitSucceeded: false,
        rollbackAcknowledged: true,
        after: BEFORE,
      }),
    ).toEqual({ kind: 'commit-unknown' })
  })

  it('acknowledged rollback and matching snapshot: verified', () => {
    expect(classify({ rollbackAcknowledged: true, after: BEFORE })).toEqual({
      kind: 'rolled-back',
      check: 'matches',
      differences: [],
    })
  })

  it('acknowledged rollback but different snapshot: reports the difference', () => {
    const outcome = classify({
      rollbackAcknowledged: true,
      after: ['reservations=6', 'sites=0'],
    })
    expect(outcome).toMatchObject({ kind: 'rolled-back', check: 'differs' })
  })

  it('acknowledged rollback but unreadable snapshot: not verified', () => {
    expect(classify({ rollbackAcknowledged: true, after: null })).toMatchObject(
      { kind: 'rolled-back', check: 'unreadable' },
    )
  })

  it('no confirmed rollback and no COMMIT: cannot have committed, unverified', () => {
    expect(classify({ rollbackAcknowledged: false })).toEqual({
      kind: 'not-committed-unconfirmed',
    })
  })
})

describe('describeOutcome never over-claims', () => {
  const text = (outcome: Outcome, command: 'seed' | 'reset' = 'seed') =>
    describeOutcome(outcome, command).join('\n')

  it('says "verified" only for a confirmed, matching rollback', () => {
    const verified = text({
      kind: 'rolled-back',
      check: 'matches',
      differences: [],
    })
    expect(verified).toMatch(/confirmed by the server/)
    expect(verified).toMatch(/Verified/)
    expect(verified).toMatch(/names and counts only/)

    for (const outcome of [
      { kind: 'not-committed-unconfirmed' },
      { kind: 'commit-unknown' },
      { kind: 'rolled-back', check: 'unreadable', differences: [] },
    ] as Outcome[]) {
      expect(text(outcome)).not.toMatch(/Verified|unchanged/)
    }
  })

  it('an unconfirmed run says no COMMIT was sent and the state is unverified', () => {
    const message = text({ kind: 'not-committed-unconfirmed' })
    expect(message).toMatch(/No COMMIT was sent/)
    expect(message).toMatch(/not verified/)
    expect(message).toMatch(/may still hold the transaction/)
    expect(message).not.toMatch(/has been rolled back|was rolled back/)
  })

  it('a failed COMMIT says outcome unknown and does not claim a rollback', () => {
    const message = text({ kind: 'commit-unknown' })
    expect(message).toMatch(/Outcome unknown/)
    expect(message).toMatch(/does not prove/)
    expect(message).toMatch(/did not retry/)
  })

  it('uncertain outcomes print read-only checks and call counts evidence only', () => {
    const message = text({ kind: 'commit-unknown' })
    expect(message).toMatch(/pg_stat_activity/)
    expect(message).toMatch(/evidence only/)
    expect(message).not.toMatch(/DELETE|TRUNCATE|DROP/)
  })

  it('seed and reset print different checks', () => {
    const seed = text({ kind: 'commit-unknown' }, 'seed')
    const reset = text({ kind: 'commit-unknown' }, 'reset')
    expect(seed).toMatch(/SELECT id, name FROM sites/)
    expect(reset).toMatch(/schema_migrations/)
    expect(reset).not.toMatch(/SELECT id, name FROM sites/)
  })

  it('a reset outcome explains how to match applied_at to its timestamp', () => {
    const outcome: Outcome = { kind: 'commit-unknown' }
    const message = describeOutcome(outcome, 'reset', {
      transactionTimestamp: '2026-12-11 19:15:00.123+00',
    }).join('\n')
    expect(message).toMatch(/2026-12-11 19:15:00\.123\+00/)
    expect(message).toMatch(/indicates it committed/)
    expect(message).toMatch(/evidence only/)
  })

  it('a seed outcome never mentions a transaction timestamp', () => {
    const message = describeOutcome({ kind: 'commit-unknown' }, 'seed', {
      transactionTimestamp: 'x',
    }).join('\n')
    expect(message).not.toMatch(/transaction timestamp/)
  })

  it('a differing snapshot lists the differences', () => {
    const message = text({
      kind: 'rolled-back',
      check: 'differs',
      differences: ['before: sites=8', 'now: sites=0'],
    })
    expect(message).toMatch(/unexpected/)
    expect(message).toMatch(/before: sites=8/)
  })
})

/** A fake client: records statements, and can fail on chosen ones. */
function fakeClient(failOn: Record<string, string> = {}) {
  const log: string[] = []
  return {
    log,
    query: async (text: string) => {
      log.push(text)
      if (failOn[text]) throw new Error(failOn[text])
    },
  }
}

describe('runTransaction', () => {
  const snapshotOf = (...snaps: Snapshot[]) => {
    let call = 0
    return async () => snaps[Math.min(call++, snaps.length - 1)]
  }

  it('commits when everything works', async () => {
    const client = fakeClient()
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE),
    )
    expect(result.outcome).toEqual({ kind: 'committed' })
    expect(client.log).toEqual(['BEGIN', 'WORK', 'COMMIT'])
  })

  it('a failing step is rolled back, confirmed and verified', async () => {
    const client = fakeClient({ WORK: 'constraint violated' })
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE, BEFORE),
    )
    expect(result.outcome).toEqual({
      kind: 'rolled-back',
      check: 'matches',
      differences: [],
    })
    expect((result.error as Error).message).toBe('constraint violated')
    expect(client.log).toEqual(['BEGIN', 'WORK', 'ROLLBACK'])
    expect(client.log).not.toContain('COMMIT')
  })

  it('a failing step whose rollback leaves different counts is reported', async () => {
    const client = fakeClient({ WORK: 'boom' })
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE, ['reservations=0', 'sites=0']),
    )
    expect(result.outcome).toMatchObject({
      kind: 'rolled-back',
      check: 'differs',
    })
  })

  it('a dead connection (rollback fails too) is unconfirmed and says no COMMIT was sent', async () => {
    const client = fakeClient({
      WORK: 'connection terminated',
      ROLLBACK: 'connection terminated',
    })
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE),
    )
    expect(result.outcome).toEqual({ kind: 'not-committed-unconfirmed' })
    expect(client.log).not.toContain('COMMIT')
  })

  it('a failing COMMIT is unknown: no retry, no rollback, no reconnect', async () => {
    const client = fakeClient({ COMMIT: 'terminating connection (57P01)' })
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE),
    )
    expect(result.outcome).toEqual({ kind: 'commit-unknown' })
    expect(client.log).toEqual(['BEGIN', 'WORK', 'COMMIT'])
  })

  it('a rollback that works but cannot be re-read is not "verified"', async () => {
    const client = fakeClient({ WORK: 'boom' })
    let call = 0
    const snapshot = async () => {
      if (call++ === 0) return BEFORE
      throw new Error('cannot read')
    }
    const result = await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshot,
    )
    expect(result.outcome).toMatchObject({
      kind: 'rolled-back',
      check: 'unreadable',
    })
  })

  it('calls beforeCommit after the work and before COMMIT', async () => {
    const client = fakeClient()
    await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE),
      { beforeCommit: () => client.log.push('ABOUT-TO-COMMIT') },
    )
    expect(client.log).toEqual(['BEGIN', 'WORK', 'ABOUT-TO-COMMIT', 'COMMIT'])
  })

  it('does not call beforeCommit when the work fails', async () => {
    const client = fakeClient({ WORK: 'boom' })
    await runTransaction(
      client,
      async () => {
        await client.query('WORK')
      },
      snapshotOf(BEFORE, BEFORE),
      { beforeCommit: () => client.log.push('ABOUT-TO-COMMIT') },
    )
    expect(client.log).not.toContain('ABOUT-TO-COMMIT')
  })

  it('throws, without starting a transaction, if the first snapshot fails', async () => {
    const client = fakeClient()
    await expect(
      runTransaction(
        client,
        async () => {},
        async () => {
          throw new Error('cannot read')
        },
      ),
    ).rejects.toThrow('cannot read')
    expect(client.log).toEqual([])
  })
})
