import { describe, expect, it } from 'vitest'
import { findAvailableSites } from '../lib/availability'
import { isRealIsoDate, rangesOverlap } from '../lib/dates'
import { siteImages } from '../lib/siteImages'
import { reservations, sites } from './mockDb.server'

// The mock data is hand-written, so a typo here would quietly skew every page
// check later. These tests keep the fixtures honest.
describe('mock data', () => {
  it('has unique site ids', () => {
    expect(new Set(sites.map((s) => s.id)).size).toBe(sites.length)
  })

  it('has unique reservation ids', () => {
    expect(new Set(reservations.map((r) => r.id)).size).toBe(
      reservations.length,
    )
  })

  it('has unique, URL-safe slugs', () => {
    expect(new Set(sites.map((s) => s.slug)).size).toBe(sites.length)
    for (const site of sites) {
      expect(site.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
  })

  it('has exactly one image entry per site slug', () => {
    expect(sites.map((s) => s.slug).sort()).toEqual(
      Object.keys(siteImages).sort(),
    )
  })

  it('has non-empty, reasonably short descriptions', () => {
    for (const site of sites) {
      expect(site.description.trim()).toBe(site.description)
      expect(site.description.length).toBeGreaterThan(20)
      expect(site.description.length).toBeLessThanOrEqual(160)
    }
  })

  it('has a mix of tent and RV sites with sensible values', () => {
    expect(sites.some((s) => s.type === 'tent')).toBe(true)
    expect(sites.some((s) => s.type === 'rv')).toBe(true)
    for (const site of sites) {
      expect(Number.isInteger(site.nightlyPriceCents)).toBe(true)
      expect(site.nightlyPriceCents).toBeGreaterThan(0)
      expect(site.maxOccupancy).toBeGreaterThan(0)
    }
  })

  it('only has reservations for existing sites, with real, ordered dates', () => {
    const siteIds = new Set(sites.map((s) => s.id))
    for (const r of reservations) {
      expect(siteIds.has(r.siteId)).toBe(true)
      expect(isRealIsoDate(r.checkIn)).toBe(true)
      expect(isRealIsoDate(r.checkOut)).toBe(true)
      expect(r.checkIn < r.checkOut).toBe(true)
    }
  })

  it('never double-books a site', () => {
    for (const a of reservations) {
      for (const b of reservations) {
        if (a.id !== b.id && a.siteId === b.siteId) {
          expect(rangesOverlap(a, b)).toBe(false)
        }
      }
    }
  })

  it('gives the page scenarios we will check by hand', () => {
    const ids = (checkIn: string, checkOut: string) =>
      findAvailableSites(sites, reservations, { checkIn, checkOut }).map(
        (s) => s.id,
      )

    // Overlapping stays hide sites 01, 03, 05 and 07.
    expect(ids('2027-07-12', '2027-07-16')).toEqual([
      'site-02',
      'site-04',
      'site-06',
      'site-08',
    ])
    // Same-day turnover: site-01 is booked until the 14th, free from the 14th.
    expect(ids('2027-07-14', '2027-07-15')).toContain('site-01')
    expect(ids('2027-07-13', '2027-07-15')).not.toContain('site-01')
  })
})
