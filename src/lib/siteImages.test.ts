import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { getSiteImage, IMAGE_WIDTHS, siteImages } from './siteImages.ts'

const dir = path.resolve(import.meta.dirname, '../assets/sites')
const slugs = Object.keys(siteImages)

/** Width and height of a lossy WebP ("VP8 " chunk), read from its header. */
function webpSize(file: string) {
  const bytes = readFileSync(path.join(dir, file))
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
  expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
  expect(bytes.toString('ascii', 12, 16)).toBe('VP8 ')
  return {
    width: bytes.readUInt16LE(26) & 0x3fff,
    height: bytes.readUInt16LE(28) & 0x3fff,
  }
}

describe('site image files and manifest', () => {
  it('has a manifest entry for every image file, and no extras', () => {
    const expected = slugs.flatMap((slug) =>
      IMAGE_WIDTHS.map((w) => `${slug}-${w}.webp`),
    )
    const onDisk = readdirSync(dir).filter((f) => f.endsWith('.webp'))
    expect(onDisk.sort()).toEqual(expected.sort())
  })

  it.each(slugs)('%s: slug is URL-safe', (slug) => {
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it.each(slugs)('%s: dimensions match the files', (slug) => {
    for (const w of IMAGE_WIDTHS) {
      expect(webpSize(`${slug}-${w}.webp`)).toEqual(siteImages[slug].sizes[w])
    }
  })

  it.each(slugs)('%s: alt text and focal point are valid', (slug) => {
    const { alt, objectPosition } = siteImages[slug]
    expect(alt.trim()).toBe(alt)
    expect(alt).toMatch(/^Illustration of an? /)
    expect(alt.length).toBeGreaterThan(10)
    expect(alt.length).toBeLessThanOrEqual(125)
    expect(objectPosition).toMatch(/^\d{1,3}% \d{1,3}%$/)
  })
})

describe('getSiteImage', () => {
  it('returns a src and a srcSet listing every width', () => {
    const image = getSiteImage('fern-hollow')!
    expect(image.src).toContain('fern-hollow-1200')
    expect(image.srcSet).toContain('fern-hollow-640')
    expect(image.srcSet).toMatch(/ 640w, .* 1200w$/)
    expect(image).toMatchObject({ width: 1200, height: 676 })
  })

  it('returns undefined for unknown slugs, including inherited property names', () => {
    expect(getSiteImage('nowhere')).toBeUndefined()
    expect(getSiteImage('constructor')).toBeUndefined()
    expect(getSiteImage('Fern-Hollow')).toBeUndefined()
  })
})
