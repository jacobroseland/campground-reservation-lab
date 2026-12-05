import { describe, expect, it } from 'vitest'
import { CAMPGROUND_TIME_ZONE, todayAtCampground } from './campground'

describe('todayAtCampground', () => {
  it('uses America/Chicago', () => {
    expect(CAMPGROUND_TIME_ZONE).toBe('America/Chicago')
  })

  it('is still yesterday in Chicago just after midnight UTC (winter, UTC-6)', () => {
    // 2026-12-05 05:59 UTC = 2026-12-04 23:59 CST
    expect(todayAtCampground(new Date('2026-12-05T05:59:59Z'))).toBe(
      '2026-12-04',
    )
    expect(todayAtCampground(new Date('2026-12-05T06:00:00Z'))).toBe(
      '2026-12-05',
    )
  })

  it('uses UTC-5 in summer (CDT)', () => {
    expect(todayAtCampground(new Date('2027-07-10T04:59:59Z'))).toBe(
      '2027-07-09',
    )
    expect(todayAtCampground(new Date('2027-07-10T05:00:00Z'))).toBe(
      '2027-07-10',
    )
  })

  it('follows the DST changes (2027: Mar 14 forward, Nov 7 back)', () => {
    // Spring forward at 02:00 CST = 08:00 UTC; midnight is still UTC-6 before it.
    expect(todayAtCampground(new Date('2027-03-14T05:59:59Z'))).toBe(
      '2027-03-13',
    )
    expect(todayAtCampground(new Date('2027-03-14T06:00:00Z'))).toBe(
      '2027-03-14',
    )
    // The next midnight is already CDT (UTC-5).
    expect(todayAtCampground(new Date('2027-03-15T04:59:59Z'))).toBe(
      '2027-03-14',
    )
    expect(todayAtCampground(new Date('2027-03-15T05:00:00Z'))).toBe(
      '2027-03-15',
    )
    // Fall back at 02:00 CDT = 07:00 UTC on Nov 7; the next midnight is CST.
    expect(todayAtCampground(new Date('2027-11-08T05:59:59Z'))).toBe(
      '2027-11-07',
    )
    expect(todayAtCampground(new Date('2027-11-08T06:00:00Z'))).toBe(
      '2027-11-08',
    )
  })

  it('does not depend on the process time zone', () => {
    const original = process.env.TZ
    try {
      for (const tz of ['UTC', 'Pacific/Auckland', 'America/Los_Angeles']) {
        process.env.TZ = tz
        expect(todayAtCampground(new Date('2026-12-05T05:59:59Z'))).toBe(
          '2026-12-04',
        )
      }
    } finally {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    }
  })
})
