import { Link } from '@tanstack/react-router'
import { useLayoutEffect, type FocusEvent, type RefObject } from 'react'
import type { MapMarker } from '../lib/campMap'
import type { SiteSearchParams } from '../lib/filters'
import { formatPrice } from '../lib/format'
import { siteFacts, type StatusLine } from '../lib/mapStatus'
import { placePopup } from '../lib/popupPlacement'
import type { Site } from '../lib/types'
import styles from './MapPopup.module.css'
import { MapStatus } from './MapStatus'

interface MapPopupProps {
  id: string
  popupRef: RefObject<HTMLElement | null>
  site: Site
  marker: MapMarker
  lines: readonly StatusLine[]
  /** Carried to the campsite page, so "back" keeps the search. */
  linkSearch: SiteSearchParams
  /** Opened by click, tap or keyboard: shows Close and stays until dismissed. */
  pinned: boolean
  /** Float next to the marker (falls back to docking if it can't fit there). */
  floating: boolean
  /** The marker button this popup belongs to, and the other markers to avoid. */
  getAnchor: () => HTMLElement | null
  obstacles: () => HTMLElement[]
  onClose: () => void
  onPointerEnter: () => void
  onPointerLeave: () => void
  onFocusOut: (event: FocusEvent<HTMLElement>) => void
}

/**
 * A compact preview for one campsite: name, availability, price and a link.
 *
 * On wide screens it floats beside its marker (`position: fixed`, so it can
 * never leave the viewport and is never clipped by the map), choosing a side
 * that covers no other marker where it can. On narrow screens it docks at the
 * bottom of the screen and exists only while a campsite is selected. It sits in
 * the DOM right after its marker, so Tab goes marker, popup, next marker.
 */
export function MapPopup({
  id,
  popupRef,
  site,
  marker,
  lines,
  linkSearch,
  pinned,
  floating,
  getAnchor,
  obstacles,
  onClose,
  onPointerEnter,
  onPointerLeave,
  onFocusOut,
}: MapPopupProps) {
  const headingId = `${id}-heading`

  // Position by writing styles straight onto the element: it follows the
  // marker on scroll and resize without re-rendering, and runs before paint so
  // the popup never flashes in the wrong place.
  useLayoutEffect(() => {
    const el = popupRef.current
    const anchor = getAnchor()
    if (!el || !floating || !anchor) return
    const place = () => {
      // Measure at the floating size: a docked popup is wider, which would make
      // it look too big to float and keep it docked forever.
      delete el.dataset.docked
      const rect = (node: Element) => {
        const r = node.getBoundingClientRect()
        return { left: r.left, top: r.top, width: r.width, height: r.height }
      }
      const frame = anchor.closest('[role="region"]')?.getBoundingClientRect()
      const here = anchor.getBoundingClientRect()
      // A marker panned out of the visible map has nothing to be beside.
      const markerVisible =
        !frame ||
        (here.left + here.width / 2 >= frame.left &&
          here.left + here.width / 2 <= frame.right &&
          here.top + here.height / 2 >= frame.top &&
          here.top + here.height / 2 <= frame.bottom)
      const { left, top, fits } = placePopup({
        anchor: rect(anchor),
        size: { width: el.offsetWidth, height: el.offsetHeight },
        viewport: {
          width: document.documentElement.clientWidth,
          height: window.innerHeight,
        },
        obstacles: obstacles().map(rect),
      })
      // Only a pinned popup may dock. A hover preview stays beside its marker
      // wherever the pointer is: it must never jump away under the mouse.
      if ((fits && markerVisible) || !pinned) {
        delete el.dataset.docked
        el.style.left = `${left}px`
        el.style.top = `${top}px`
      } else {
        // Nowhere near the marker works: dock at the bottom instead, so the
        // popup stays visible and usable.
        el.dataset.docked = ''
        el.style.left = ''
        el.style.top = ''
      }
    }
    place()
    window.addEventListener('resize', place)
    // Capture: also hears the map's own sideways scrolling.
    window.addEventListener('scroll', place, { capture: true, passive: true })
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, { capture: true })
      el.style.left = ''
      el.style.top = ''
      delete el.dataset.docked
    }
  }, [popupRef, floating, getAnchor, obstacles, site.slug, pinned])

  return (
    <section
      id={id}
      ref={popupRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      className={`${styles.popup} ${floating ? styles.floating : styles.docked}`}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onBlur={onFocusOut}
    >
      <div className={styles.header}>
        <span
          className={`${styles.badge} ${marker.kind === 'rv' ? styles.rv : styles.tent}`}
          aria-hidden="true"
        >
          {marker.number}
        </span>
        <div className={styles.title}>
          <h3 id={headingId} className={styles.name}>
            {site.name}
          </h3>
          <p className={styles.facts}>
            {siteFacts(site).map((fact, index) => (
              <span key={fact}>
                {index > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className={styles.visuallyHidden}>, </span>
                  </>
                )}
                {fact}
              </span>
            ))}
          </p>
          <p className={styles.price}>
            {formatPrice(site.nightlyPriceCents)} per night
          </p>
        </div>
        {pinned && (
          <button type="button" className={styles.close} onClick={onClose}>
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              focusable="false"
              className={styles.closeIcon}
            >
              <path
                d="M4 4l8 8M12 4l-8 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className={styles.visuallyHidden}>
              Close preview of {site.name}
            </span>
          </button>
        )}
      </div>
      <MapStatus lines={lines} />
      <Link
        to="/sites/$slug"
        params={{ slug: site.slug }}
        search={linkSearch}
        className={styles.details}
      >
        View campsite
        <span className={styles.visuallyHidden}>: {site.name}</span>
      </Link>
    </section>
  )
}
