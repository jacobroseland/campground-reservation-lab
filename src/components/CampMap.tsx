import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
} from 'react'
import { campMarkers, getMapImage, markerPercent } from '../lib/campMap'
import type { SiteFilters, SiteSearchParams } from '../lib/filters'
import {
  initialPreviewState,
  previewReducer,
  visibleSlug,
} from '../lib/mapPreview'
import { markerLabel, statusLines } from '../lib/mapStatus'
import type { SiteMapStatus } from '../lib/siteSearch'
import type { TonightInfo } from '../lib/tonight'
import type { DateRange, Site } from '../lib/types'
import styles from './CampMap.module.css'
import { MapPopup } from './MapPopup'
import { MapSiteList, type MapEntry } from './MapSiteList'
import { StatusIcon } from './MapStatus'

interface CampMapProps {
  sites: readonly Site[]
  /** Keyed by site id. */
  statuses: Record<string, SiteMapStatus>
  tonight?: TonightInfo
  /** The valid searched stay and filters, for status wording and the subtotal. */
  range?: DateRange
  filters?: SiteFilters
  /** The valid search, carried to every campsite link. */
  linkSearch: SiteSearchParams
}

const subscribeNothing = () => () => {}
/** False while rendering on the server and hydrating, true afterwards. */
function useHydrated() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

// Phones narrower than this dock the popup. From here up it floats beside its
// marker, falling back to docking only when it truly has no room there.
const WIDE_QUERY = '(min-width: 30rem)'
function subscribeWide(callback: () => void) {
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
/** True on screens wide enough to try floating the popup beside its marker. */
function useWide() {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  )
}

const HOVER_IN_MS = 120
const HOVER_SWITCH_MS = 280
const HOVER_OUT_MS = 250

/**
 * The illustrated campground map with a numbered marker beside each campsite.
 *
 * Without JavaScript (and while loading) the page is the picture plus the
 * complete linked list; the markers are buttons that appear once the page is
 * interactive, because without scripts they could not do anything.
 */
export function CampMap({
  sites,
  statuses,
  tonight,
  range,
  filters,
  linkSearch,
}: CampMapProps) {
  const image = getMapImage()
  const hydrated = useHydrated()
  const wide = useWide()
  const panelId = useId()
  const listId = `${panelId}-list`
  const [preview, dispatch] = useReducer(previewReducer, initialPreviewState)
  const shown = visibleSlug(preview)

  const entries: MapEntry[] = useMemo(
    () =>
      campMarkers.flatMap((marker) => {
        const site = sites.find((s) => s.slug === marker.slug)
        const status = site && statuses[site.id]
        if (!site || !status) return []
        return [
          {
            marker,
            site,
            status,
            lines: statusLines(site.id, status, { range, filters, tonight }),
          },
        ]
      }),
    [sites, statuses, range, filters, tonight],
  )

  // --- Preview: hover (mouse only), pin (click, tap, Enter, Space) ---------
  const popupRef = useRef<HTMLElement>(null)
  const markerRefs = useRef(new Map<string, HTMLButtonElement>())
  const hoverTimer = useRef<number | undefined>(undefined)
  const wantsFocus = useRef(false)
  const lastPointer = useRef<string>('')

  const clearHoverTimer = () => window.clearTimeout(hoverTimer.current)
  useEffect(() => () => window.clearTimeout(hoverTimer.current), [])

  const close = useCallback(() => {
    const slug = preview.pinned
    // Only pull focus back to the marker if it was inside the preview;
    // otherwise the user has already moved on.
    const focusWasInside = popupRef.current?.contains(document.activeElement)
    dispatch({ type: 'dismiss' })
    if (slug && focusWasInside) markerRefs.current.get(slug)?.focus()
  }, [preview.pinned])

  // Escape closes, from anywhere on the page while a preview is up.
  const open = shown !== null
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, close])

  // A press outside the markers and the preview dismisses a pinned preview.
  useEffect(() => {
    if (!preview.pinned) return
    const onPress = (event: MouseEvent) => {
      const target = event.target as Element
      if (
        popupRef.current?.contains(target) ||
        target.closest('[data-map-marker]')
      ) {
        return
      }
      dispatch({ type: 'dismiss' })
    }
    // A click, not a press: dragging the map to pan it must not dismiss.
    document.addEventListener('click', onPress)
    return () => document.removeEventListener('click', onPress)
  }, [preview.pinned])

  // After a marker is activated, move focus into the popup so keyboard and
  // screen reader users land on its content. It is fixed to the viewport, so
  // there is nothing to scroll to.
  useEffect(() => {
    if (preview.pinned && wantsFocus.current) {
      wantsFocus.current = false
      popupRef.current?.focus({ preventScroll: true })
    }
  }, [preview.pinned])

  function onPopupFocusOut(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget
    if (
      preview.pinned &&
      next instanceof Element &&
      !event.currentTarget.contains(next) &&
      !next.closest('[data-map-marker]')
    ) {
      dispatch({ type: 'dismiss' })
    }
  }

  // --- Panning on narrow screens -------------------------------------------
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [pan, setPan] = useState({
    canScroll: false,
    atStart: true,
    atEnd: false,
  })
  const [hasPanned, setHasPanned] = useState(false)

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const update = () => {
      const canScroll = el.scrollWidth > el.clientWidth + 1
      const atStart = el.scrollLeft <= 1
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
      setPan((prev) =>
        prev.canScroll === canScroll &&
        prev.atStart === atStart &&
        prev.atEnd === atEnd
          ? prev
          : { canScroll, atStart, atEnd },
      )
    }
    const onScroll = () => {
      update()
      if (el.scrollLeft > 8) setHasPanned(true)
    }
    // A ResizeObserver reports once when it starts watching, so the first
    // measurement needs no separate call.
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [])

  function panBy(direction: -1 | 1) {
    const el = scrollerRef.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({
      left: direction * el.clientWidth * 0.7,
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  const getAnchor = useCallback(
    () => (shown ? (markerRefs.current.get(shown) ?? null) : null),
    [shown],
  )
  const otherMarkers = useCallback(
    () =>
      [...markerRefs.current.entries()]
        .filter(([slug]) => slug !== shown)
        .map(([, node]) => node),
    [shown],
  )

  return (
    <div>
      <p className={styles.skip}>
        <a href={`#${listId}`}>Skip the map to the list of campsites</a>
      </p>
      <div className={styles.mapColumn}>
        {pan.canScroll && !hasPanned && (
          <p className={styles.hint}>
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              focusable="false"
              className={styles.hintIcon}
            >
              <path
                d="M9.5 3.5L5 8l4.5 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Swipe or drag the map sideways to see all of it</span>
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              focusable="false"
              className={styles.hintIcon}
            >
              <path
                d="M6.5 3.5L11 8l-4.5 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </p>
        )}
        <div className={styles.frame}>
          {/* A scrollable area must be reachable by keyboard so its arrow
                keys can pan it, so it takes focus and has a name. */}
          <div
            ref={scrollerRef}
            className={styles.scroller}
            role="region"
            aria-label="Campground map. Scroll sideways to see all of it; the campsite list below has every campsite."
            // A scrollable area must be keyboard-reachable so arrow keys can pan it.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <div className={styles.canvas}>
              <img
                className={styles.image}
                src={image.src}
                srcSet={image.srcSet}
                sizes="min(68rem, max(45rem, calc(100vw - 2rem)))"
                width={image.width}
                height={image.height}
                alt={image.alt}
                decoding="async"
              />
              {hydrated &&
                entries.map(({ marker, site, status, lines }) => {
                  const state = markerState(status)
                  const popupOpen = shown === site.slug
                  return (
                    <Fragment key={site.slug}>
                      <button
                        ref={(node) => {
                          if (node) markerRefs.current.set(site.slug, node)
                          else markerRefs.current.delete(site.slug)
                        }}
                        type="button"
                        data-map-marker=""
                        data-state={state}
                        data-selected={shown === site.slug ? '' : undefined}
                        className={styles.hit}
                        style={markerPercent(marker)}
                        aria-label={markerLabel(site.name, site.type, lines)}
                        aria-expanded={preview.pinned === site.slug}
                        aria-controls={
                          preview.pinned === site.slug ? panelId : undefined
                        }
                        onPointerEnter={(event) => {
                          if (event.pointerType === 'touch') return
                          clearHoverTimer()
                          // Switching from one open preview to another waits a
                          // little longer, so brushing past a marker on the way
                          // to the popup doesn't swap it.
                          hoverTimer.current = window.setTimeout(
                            () => dispatch({ type: 'hover', slug: site.slug }),
                            shown === null ? HOVER_IN_MS : HOVER_SWITCH_MS,
                          )
                        }}
                        onPointerLeave={() => {
                          clearHoverTimer()
                          hoverTimer.current = window.setTimeout(
                            () => dispatch({ type: 'unhover' }),
                            HOVER_OUT_MS,
                          )
                        }}
                        onPointerDown={(event) => {
                          lastPointer.current = event.pointerType
                        }}
                        onClick={(event) => {
                          clearHoverTimer()
                          // A real mouse click keeps focus where the pointer
                          // is: nothing jumps. Keyboard (detail 0) and touch
                          // move focus into the popup so those users land on
                          // its content.
                          const fromMouse =
                            lastPointer.current === 'mouse' && event.detail > 0
                          lastPointer.current = ''
                          if (preview.pinned !== site.slug && !fromMouse) {
                            wantsFocus.current = true
                          }
                          dispatch({ type: 'toggle-pin', slug: site.slug })
                        }}
                      >
                        <span
                          className={`${styles.marker} ${marker.kind === 'rv' ? styles.rv : styles.tent}`}
                          aria-hidden="true"
                        >
                          {marker.number}
                          {state !== 'match' && (
                            <span
                              className={`${styles.badge} ${styles[marker.away]}`}
                            >
                              {(state === 'filtered' || state === 'both') && (
                                <StatusIcon
                                  kind="filters"
                                  className={styles.badgeIcon}
                                />
                              )}
                              {(state === 'booked' || state === 'both') && (
                                <StatusIcon
                                  kind="booked"
                                  className={styles.badgeIcon}
                                />
                              )}
                            </span>
                          )}
                        </span>
                      </button>
                      {popupOpen && (
                        <MapPopup
                          id={panelId}
                          popupRef={popupRef}
                          site={site}
                          marker={marker}
                          lines={lines}
                          linkSearch={linkSearch}
                          pinned={preview.pinned === site.slug}
                          floating={wide}
                          getAnchor={getAnchor}
                          obstacles={otherMarkers}
                          onClose={close}
                          onPointerEnter={clearHoverTimer}
                          onPointerLeave={() => {
                            clearHoverTimer()
                            hoverTimer.current = window.setTimeout(
                              () => dispatch({ type: 'unhover' }),
                              HOVER_OUT_MS,
                            )
                          }}
                          onFocusOut={onPopupFocusOut}
                        />
                      )}
                    </Fragment>
                  )
                })}
            </div>
          </div>
          {pan.canScroll && !pan.atStart && (
            <div
              className={`${styles.fade} ${styles.fadeStart}`}
              aria-hidden="true"
            />
          )}
          {pan.canScroll && !pan.atEnd && (
            <div
              className={`${styles.fade} ${styles.fadeEnd}`}
              aria-hidden="true"
            />
          )}
          {hydrated && pan.canScroll && (
            <>
              <button
                type="button"
                className={`${styles.pan} ${styles.panStart}`}
                aria-label="Scroll the map left"
                aria-disabled={pan.atStart}
                onClick={() => !pan.atStart && panBy(-1)}
              >
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  focusable="false"
                  className={styles.panIcon}
                >
                  <path
                    d="M9.5 3.5L5 8l4.5 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className={`${styles.pan} ${styles.panEnd}`}
                aria-label="Scroll the map right"
                aria-disabled={pan.atEnd}
                onClick={() => !pan.atEnd && panBy(1)}
              >
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  focusable="false"
                  className={styles.panIcon}
                >
                  <path
                    d="M6.5 3.5L11 8l-4.5 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </>
          )}
        </div>
        <Legend />
        <p className={styles.note}>
          Illustrative map. The layout, and scenery such as tables, fire rings,
          the dock, bridge and trails, is a fictional concept and not a promise
          of any amenity. Each campsite&rsquo;s facts come from its listing.
        </p>
      </div>
      <MapSiteList id={listId} entries={entries} linkSearch={linkSearch} />
    </div>
  )
}

type MarkerState = 'match' | 'filtered' | 'booked' | 'both'

function markerState(status: SiteMapStatus): MarkerState {
  const filtered = status.unmet.length > 0
  if (filtered && status.bookedForDates) return 'both'
  if (filtered) return 'filtered'
  return status.bookedForDates ? 'booked' : 'match'
}

/** What the marker shapes and dimmed styles mean. Words first, shapes second. */
function Legend() {
  return (
    <ul className={styles.legend} aria-label="Map key">
      <li>
        <span className={`${styles.key} ${styles.tent}`} aria-hidden="true" />
        Tent site
      </li>
      <li>
        <span className={`${styles.key} ${styles.rv}`} aria-hidden="true" />
        RV site
      </li>
      <li>
        <StatusIcon kind="filters" className={styles.keyIcon} />
        Doesn&rsquo;t match your filters
      </li>
      <li>
        <StatusIcon kind="booked" className={styles.keyIcon} />
        Booked for your dates
      </li>
    </ul>
  )
}
