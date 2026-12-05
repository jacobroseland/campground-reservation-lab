import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { sites } from '../server/mockDb.server'
import {
  campMarkers,
  getMapImage,
  MAP_SOURCE,
  MAP_WIDTHS,
  MIN_MAP_WIDTH,
} from './campMap'

const dir = path.resolve(import.meta.dirname, '../assets/map')

/**
 * Where the tent or RV, and the table and fire ring beside it, are drawn in
 * the source illustration (x0, y0, x1, y1 in source pixels), plus the clearing
 * as an ellipse (centre x, y, radius x, y). Measured by hand from the image.
 * They let the tests prove each marker sits beside its artwork, inside its
 * clearing, and covers nothing, at the smallest and largest map sizes.
 */
const artwork: Record<
  string,
  {
    main: [number, number, number, number]
    props: [number, number, number, number][]
    clearing: [number, number, number, number]
  }
> = {
  'fern-hollow': {
    main: [308, 680, 373, 717],
    props: [
      [400, 712, 440, 732],
      [368, 732, 398, 750],
    ],
    clearing: [378, 722, 130, 70],
  },
  'cedar-nook': {
    main: [230, 207, 287, 237],
    props: [
      [300, 235, 335, 250],
      [272, 252, 300, 265],
    ],
    clearing: [288, 247, 101, 59],
  },
  'lakeview-point': {
    main: [967, 210, 1022, 237],
    props: [
      [1030, 240, 1062, 254],
      [1002, 257, 1027, 270],
    ],
    clearing: [1015, 252, 98, 56],
  },
  'owls-perch': {
    main: [1052, 617, 1112, 647],
    props: [
      [1120, 649, 1160, 667],
      [1087, 671, 1115, 688],
    ],
    clearing: [1097, 659, 116, 57],
  },
  'pine-ridge': {
    main: [1242, 402, 1352, 462],
    props: [
      [1224, 456, 1262, 475],
      [1192, 476, 1219, 491],
    ],
    clearing: [1275, 450, 140, 70],
  },
  'aspen-bend': {
    main: [562, 365, 657, 422],
    props: [
      [632, 417, 667, 434],
      [672, 429, 697, 442],
    ],
    clearing: [618, 416, 133, 78],
  },
  'trailhead-pull-through': {
    main: [840, 700, 930, 755],
    props: [
      [820, 766, 860, 785],
      [872, 769, 900, 786],
    ],
    clearing: [861, 755, 134, 77],
  },
  'quiet-hollow': {
    main: [155, 450, 212, 484],
    props: [
      [230, 481, 270, 499],
      [200, 500, 222, 514],
    ],
    clearing: [228, 497, 129, 73],
  },
}

/** Marker diameter in CSS px, the same at every map size. */
const MARKER_SIZE = 26
const MARKERS = [
  { label: 'phone canvas', mapWidth: MIN_MAP_WIDTH, size: MARKER_SIZE },
  { label: 'wide screen', mapWidth: 1088, size: MARKER_SIZE },
]
const TOUCH_TARGET = 44

function gapToBox(
  cx: number,
  cy: number,
  box: [number, number, number, number],
): number {
  const dx = Math.max(box[0] - cx, 0, cx - box[2])
  const dy = Math.max(box[1] - cy, 0, cy - box[3])
  return Math.hypot(dx, dy)
}

describe('map image files', () => {
  it('has one WebP per width, at the source aspect ratio, and no extras', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.webp'))
    expect(files.sort()).toEqual(
      MAP_WIDTHS.map((w) => `camp-map-${w}.webp`).sort(),
    )
    for (const w of MAP_WIDTHS) {
      const bytes = readFileSync(path.join(dir, `camp-map-${w}.webp`))
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
      const width = bytes.readUInt16LE(26) & 0x3fff
      const height = bytes.readUInt16LE(28) & 0x3fff
      expect(width).toBe(w)
      expect(height).toBe(
        Math.round((w * MAP_SOURCE.height) / MAP_SOURCE.width),
      )
    }
  })

  it('builds an <img> description with alt text and a srcset', () => {
    const image = getMapImage()
    expect(image.alt.length).toBeGreaterThan(20)
    expect(image.srcSet.split(',')).toHaveLength(MAP_WIDTHS.length)
  })
})

describe('campMarkers', () => {
  it('has exactly one marker per mock site, numbered 1..n, with matching type', () => {
    expect(campMarkers.map((m) => m.number)).toEqual(
      campMarkers.map((_, i) => i + 1),
    )
    expect(campMarkers.map((m) => m.slug).sort()).toEqual(
      sites.map((s) => s.slug).sort(),
    )
    for (const marker of campMarkers) {
      const site = sites.find((s) => s.slug === marker.slug)!
      expect(marker.kind).toBe(site.type)
    }
  })

  it('puts Lakeview Point by the lake (upper right) and Aspen Bend by the river', () => {
    const lakeview = campMarkers.find((m) => m.slug === 'lakeview-point')!
    const aspen = campMarkers.find((m) => m.slug === 'aspen-bend')!
    expect(lakeview.x).toBeGreaterThan(MAP_SOURCE.width * 0.55)
    expect(lakeview.y).toBeLessThan(MAP_SOURCE.height * 0.35)
    // The river's bend sits left of centre in the middle band of the map.
    expect(aspen.x).toBeLessThan(MAP_SOURCE.width * 0.5)
    expect(aspen.y).toBeGreaterThan(MAP_SOURCE.height * 0.3)
    expect(aspen.y).toBeLessThan(MAP_SOURCE.height * 0.6)
  })

  it('keeps every marker inside the image', () => {
    for (const m of campMarkers) {
      expect(m.x).toBeGreaterThan(0)
      expect(m.x).toBeLessThan(MAP_SOURCE.width)
      expect(m.y).toBeGreaterThan(0)
      expect(m.y).toBeLessThan(MAP_SOURCE.height)
    }
  })

  it('puts each status badge on the side facing away from its artwork', () => {
    for (const m of campMarkers) {
      const [x0, y0, x1, y1] = artwork[m.slug].main
      const cx = (x0 + x1) / 2
      const cy = (y0 + y1) / 2
      const away = {
        top: cy > m.y,
        bottom: cy < m.y,
        left: cx > m.x,
        right: cx < m.x,
      }
      expect(away[m.away], m.slug).toBe(true)
    }
  })

  describe.each(MARKERS)('at the $label size', ({ mapWidth, size }) => {
    const scale = mapWidth / MAP_SOURCE.width // CSS px per source px
    const radius = size / 2 / scale // marker radius in source px

    it('touch targets (44px) never overlap each other', () => {
      for (const a of campMarkers) {
        for (const b of campMarkers) {
          if (a.number >= b.number) continue
          const distance = Math.hypot(a.x - b.x, a.y - b.y) * scale
          expect(distance, `${a.slug} / ${b.slug}`).toBeGreaterThanOrEqual(
            TOUCH_TARGET,
          )
        }
      }
    })

    it.each(campMarkers.map((m) => [m.slug, m] as const))(
      '%s: beside its tent or RV, covering no artwork, inside its clearing',
      (slug, marker) => {
        const art = artwork[slug]
        const own = gapToBox(marker.x, marker.y, art.main) - radius
        // Close enough to read as belonging to it, but not touching it.
        expect(own).toBeGreaterThan(0)
        expect(own * scale).toBeLessThan(12)
        for (const prop of art.props) {
          expect(gapToBox(marker.x, marker.y, prop) - radius).toBeGreaterThan(0)
        }
        // The whole marker circle is inside the clearing ellipse.
        const [cx, cy, rx, ry] = art.clearing
        for (let step = 0; step < 16; step++) {
          const t = (step * Math.PI) / 8
          const px = marker.x + radius * Math.cos(t)
          const py = marker.y + radius * Math.sin(t)
          expect(
            ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2,
          ).toBeLessThanOrEqual(1)
        }
      },
    )

    it("covers no other site's artwork", () => {
      for (const marker of campMarkers) {
        for (const [slug, art] of Object.entries(artwork)) {
          if (slug === marker.slug) continue
          for (const box of [art.main, ...art.props]) {
            expect(gapToBox(marker.x, marker.y, box) - radius).toBeGreaterThan(
              0,
            )
          }
        }
      }
    })
  })
})
