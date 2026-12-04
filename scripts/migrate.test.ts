import { describe, expect, it } from 'vitest'
import {
  checksumOf,
  describeError,
  MigrationError,
  parseMigrationFiles,
  planMigrations,
} from './migrate.ts'

const file = (filename: string, sql = 'SELECT 1;') => ({ filename, sql })

describe('parseMigrationFiles', () => {
  it('sorts by number, not alphabetically', () => {
    const files = parseMigrationFiles([
      file('1000_later.sql'),
      file('002_second.sql'),
      file('999_almost.sql'),
      file('001_first.sql'),
    ])
    expect(files.map((f) => f.version)).toEqual(['001', '002', '999', '1000'])
  })

  it('records a checksum of the exact file contents', () => {
    const [parsed] = parseMigrationFiles([file('001_a.sql', 'SELECT 1;')])
    expect(parsed.checksum).toBe(checksumOf('SELECT 1;'))
    expect(checksumOf('SELECT 1;')).not.toBe(checksumOf('SELECT 1; '))
  })

  it.each(['create_sites.sql', '01_a.sql', '001_Create.sql', '001-a.sql'])(
    'rejects the badly named file %s',
    (filename) => {
      expect(() => parseMigrationFiles([file(filename)])).toThrow(
        MigrationError,
      )
    },
  )

  it('rejects two files with the same number', () => {
    expect(() =>
      parseMigrationFiles([file('001_a.sql'), file('001_b.sql')]),
    ).toThrow(/share the number 001/)
  })
})

describe('planMigrations', () => {
  const files = parseMigrationFiles([
    file('001_a.sql', 'A'),
    file('002_b.sql', 'B'),
    file('003_c.sql', 'C'),
  ])
  const applied = (...versions: string[]) =>
    new Map(
      versions.map((v) => [v, files.find((f) => f.version === v)!.checksum]),
    )

  it('returns everything on an empty database', () => {
    expect(planMigrations(files, new Map())).toHaveLength(3)
  })

  it('returns only what has not been applied, in order', () => {
    const pending = planMigrations(files, applied('001', '002'))
    expect(pending.map((f) => f.version)).toEqual(['003'])
  })

  it('returns nothing when everything is applied', () => {
    expect(planMigrations(files, applied('001', '002', '003'))).toEqual([])
  })

  it('refuses a file edited after it was applied', () => {
    const edited = parseMigrationFiles([file('001_a.sql', 'A, edited')])
    expect(() => planMigrations(edited, applied('001'))).toThrow(
      /changed after it was applied/,
    )
  })

  it('refuses when an applied migration has no file any more', () => {
    expect(() => planMigrations(files.slice(1), applied('001', '002'))).toThrow(
      /file is missing/,
    )
  })

  it('refuses a new migration numbered below an applied one', () => {
    const withGap = files.filter((f) => f.version !== '002')
    expect(() => planMigrations(files, applied('001', '003'))).toThrow(
      /older than an already-applied/,
    )
    // Control: with 002 never having existed, nothing is out of order.
    expect(planMigrations(withGap, applied('001', '003'))).toEqual([])
  })
})

describe('describeError', () => {
  it('uses the message of an ordinary error', () => {
    expect(describeError(new Error('boom'))).toBe('boom')
  })

  it('stringifies anything else', () => {
    expect(describeError('nope')).toBe('nope')
  })
})
