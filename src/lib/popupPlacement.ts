/**
 * Where a small popup goes next to a map marker. Pure geometry in viewport
 * pixels, so the rules can be tested without a browser.
 *
 * The popup tries the right of the marker first, then the left, below and
 * above, and takes the first side that fits in the viewport and covers no
 * other marker. If every side covers something it takes the side that covers
 * the fewest. It is always nudged to stay inside the viewport.
 */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export type PopupSide = 'right' | 'left' | 'below' | 'above'

const SIDES: readonly PopupSide[] = ['right', 'left', 'below', 'above']

export interface PlacementInput {
  /** The marker the popup belongs to. */
  anchor: Box
  /** The popup's own size. */
  size: { width: number; height: number }
  viewport: { width: number; height: number }
  /** Other markers the popup should avoid covering. */
  obstacles?: readonly Box[]
  /** Space between the marker and the popup. */
  gap?: number
  /** Least space between the popup and the viewport edge. */
  margin?: number
}

export interface Placement {
  left: number
  top: number
  side: PopupSide
  /**
   * False when no side has room (a very small viewport, or a marker with no
   * space on any side). The caller should fall back to docking the popup.
   */
  fits: boolean
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  )
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max))

export function placePopup({
  anchor,
  size,
  viewport,
  obstacles = [],
  gap = 8,
  margin = 8,
}: PlacementInput): Placement {
  const { width, height } = size
  const centreX = anchor.left + anchor.width / 2
  const centreY = anchor.top + anchor.height / 2
  const maxLeft = viewport.width - width - margin
  const maxTop = viewport.height - height - margin

  const candidates = SIDES.map((side) => {
    const raw = {
      right: {
        left: anchor.left + anchor.width + gap,
        top: centreY - height / 2,
      },
      left: { left: anchor.left - gap - width, top: centreY - height / 2 },
      below: {
        left: centreX - width / 2,
        top: anchor.top + anchor.height + gap,
      },
      above: { left: centreX - width / 2, top: anchor.top - gap - height },
    }[side]
    // The side must fit along its own axis; the other axis is nudged inside.
    const fits =
      side === 'right'
        ? raw.left <= maxLeft
        : side === 'left'
          ? raw.left >= margin
          : side === 'below'
            ? raw.top <= maxTop
            : raw.top >= margin
    const left = clamp(raw.left, margin, maxLeft)
    const top = clamp(raw.top, margin, maxTop)
    const box = { left, top, width, height }
    const covered = obstacles.filter((o) => overlaps(box, o)).length
    return { side, left, top, fits, covered, onAnchor: overlaps(box, anchor) }
  })

  const usable = candidates.filter((c) => c.fits && !c.onAnchor)
  const pool = usable.length > 0 ? usable : candidates
  // Fewest covered markers; ties keep the preference order (right first).
  const best = pool.reduce((a, b) => (b.covered < a.covered ? b : a))
  return {
    left: best.left,
    top: best.top,
    side: best.side,
    fits: usable.length > 0,
  }
}
