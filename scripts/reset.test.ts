import { describe, expect, it } from 'vitest'
import {
  confirmationAccepted,
  confirmReset,
  ConfirmationRefused,
  warningLines,
  type KnownContents,
} from './reset.ts'

const CONTENTS: KnownContents = {
  tables: ['reservations=6', 'schema_migrations=2', 'sites=8'],
  views: [],
  extensions: ['btree_gist'],
}
const TARGET = { host: '127.0.0.1', port: 5432, database: 'campground_dev' }

describe('warningLines', () => {
  const text = warningLines(TARGET, CONTENTS).join('\n')

  it('names the exact target', () => {
    expect(text).toMatch(/127\.0\.0\.1:5432\/campground_dev/)
  })

  it('says what is dropped and that CASCADE can reach beyond public', () => {
    expect(text).toMatch(/DROP SCHEMA public CASCADE/)
    expect(text).toMatch(/outside public that depend on/)
  })

  it('lists tables with exact counts, views and extensions', () => {
    expect(text).toMatch(/reservations=6, schema_migrations=2, sites=8/)
    expect(text).toMatch(/views and materialized views: \(none\)/)
    expect(text).toMatch(/installed extensions: btree_gist/)
  })

  it('admits the list is not exhaustive', () => {
    expect(text).toMatch(/Not exhaustive/)
    expect(text).toMatch(/functions, types, sequences/)
  })

  it('says what it does not touch', () => {
    expect(text).toMatch(/dev stamp, other databases, or the Docker volume/)
  })

  it('does not promise a preview or a dry run', () => {
    expect(text).not.toMatch(/dry.?run|preview/i)
  })
})

describe('confirmationAccepted', () => {
  it('accepts only the exact database name', () => {
    expect(confirmationAccepted('campground_dev')).toBe(true)
  })

  it.each([
    '',
    'yes',
    'y',
    'campground_test',
    'Campground_Dev',
    ' campground_dev',
    'campground_dev ',
    'campground_dev\n',
  ])('rejects %j', (typed) => {
    expect(confirmationAccepted(typed)).toBe(false)
  })
})

describe('confirmReset', () => {
  it('refuses when there is no terminal to ask on', async () => {
    await expect(confirmReset(null)).rejects.toThrow(ConfirmationRefused)
    await expect(confirmReset(null)).rejects.toThrow(/Nothing was changed/)
  })

  it('refuses a wrong answer', async () => {
    await expect(confirmReset(async () => 'yes')).rejects.toThrow(
      /Not confirmed/,
    )
  })

  it('proceeds on the exact name', async () => {
    await expect(
      confirmReset(async () => 'campground_dev'),
    ).resolves.toBeUndefined()
  })

  it('asks with the database name in the question', async () => {
    let asked = ''
    await confirmReset(async (question) => {
      asked = question
      return 'campground_dev'
    })
    expect(asked).toMatch(/campground_dev/)
  })
})
