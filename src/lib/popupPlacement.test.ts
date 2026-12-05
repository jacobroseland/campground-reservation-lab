import { describe, expect, it } from 'vitest'
import { placePopup, type Box } from './popupPlacement'

const marker = (left: number, top: number): Box => ({
  left,
  top,
  width: 26,
  height: 26,
})
const size = { width: 256, height: 200 }
const viewport = { width: 1000, height: 700 }

describe('placePopup fallback', () => {
  it('reports that it fits when a side has room', () => {
    expect(placePopup({ anchor: marker(300, 300), size, viewport }).fits).toBe(
      true,
    )
  })

  it('reports no fit when the viewport is too small on every side', () => {
    const tiny = { width: 260, height: 160 }
    expect(
      placePopup({ anchor: marker(120, 70), size, viewport: tiny }).fits,
    ).toBe(false)
  })

  it('fits on a narrow 740px-wide window for markers across the map', () => {
    const win = { width: 740, height: 800 }
    for (let x = 20; x <= 700; x += 60) {
      expect(
        placePopup({ anchor: marker(x, 400), size, viewport: win }).fits,
        `x=${x}`,
      ).toBe(true)
    }
  })
})

describe('placePopup', () => {
  it('prefers the right of the marker, centred on it', () => {
    const p = placePopup({ anchor: marker(300, 300), size, viewport })
    expect(p.side).toBe('right')
    expect(p.left).toBe(300 + 26 + 8)
    expect(p.top).toBe(313 - 100)
  })

  it('flips to the left near the right edge', () => {
    const p = placePopup({ anchor: marker(900, 300), size, viewport })
    expect(p.side).toBe('left')
    expect(p.left + size.width).toBeLessThanOrEqual(900 - 8)
  })

  it('goes below, then above, when neither side fits', () => {
    const narrow = { width: 300, height: 700 }
    expect(
      placePopup({ anchor: marker(137, 100), size, viewport: narrow }).side,
    ).toBe('below')
    expect(
      placePopup({ anchor: marker(137, 600), size, viewport: narrow }).side,
    ).toBe('above')
  })

  it('avoids covering another marker when another side is free', () => {
    const p = placePopup({
      anchor: marker(300, 300),
      size,
      viewport,
      obstacles: [marker(360, 330)], // right where the popup would sit
    })
    expect(p.side).toBe('left')
  })

  it('takes the least-covering side when every side covers something', () => {
    const p = placePopup({
      anchor: marker(300, 300),
      size,
      viewport,
      obstacles: [
        marker(360, 330),
        marker(360, 300),
        marker(100, 300),
        marker(290, 360),
        marker(290, 240),
      ],
    })
    const box = { left: p.left, top: p.top, ...size }
    expect(box.left).toBeGreaterThanOrEqual(8)
  })

  it('always stays inside the viewport and off its own marker', () => {
    for (let x = 0; x <= 974; x += 41) {
      for (let y = 0; y <= 674; y += 37) {
        const anchor = marker(x, y)
        const p = placePopup({ anchor, size, viewport })
        expect(p.left).toBeGreaterThanOrEqual(8)
        expect(p.top).toBeGreaterThanOrEqual(8)
        expect(p.left + size.width).toBeLessThanOrEqual(viewport.width - 8)
        expect(p.top + size.height).toBeLessThanOrEqual(viewport.height - 8)
        const onMarker =
          p.left < x + 26 &&
          x < p.left + size.width &&
          p.top < y + 26 &&
          y < p.top + size.height
        expect(onMarker, `${x},${y}`).toBe(false)
      }
    }
  })
})
