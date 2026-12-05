import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkPublicBuild } from '../lib/check-build.ts'

function publicDir(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'pinecrest-public-'))
  for (const file of files) {
    const path = join(root, file)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, 'x')
  }
  return root
}

describe('checkPublicBuild', () => {
  it('accepts fingerprinted files under assets/', () => {
    const dir = publicDir([
      'assets/index-DNfxnc7-.js',
      'assets/fern-hollow-1200-DmvTFoPz.webp',
      'assets/sites_._slug-PJ3-2POi.js',
    ])
    expect(checkPublicBuild(dir)).toEqual([])
  })

  it('accepts the test fixture', () => {
    expect(
      checkPublicBuild(resolve(import.meta.dirname, 'fixtures/public')),
    ).toEqual([])
  })

  it('rejects a file outside assets/ (it would never be uploaded)', () => {
    const dir = publicDir(['assets/index-DNfxnc7-.js', 'favicon.ico'])
    expect(checkPublicBuild(dir)).toEqual([
      expect.stringContaining('favicon.ico: not under assets/'),
    ])
  })

  it('rejects a file without a content hash (not safe as immutable)', () => {
    const dir = publicDir(['assets/logo.png', 'assets/app.js'])
    expect(checkPublicBuild(dir)).toHaveLength(2)
    expect(checkPublicBuild(dir)[0]).toContain('no content hash')
  })

  it('rejects an empty build', () => {
    expect(checkPublicBuild(publicDir([]))).toEqual([
      'The static build is empty.',
    ])
  })
})
