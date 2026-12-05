/**
 * Which campsite the map's preview shows. A pure reducer, so every rule below
 * can be tested without a browser.
 *
 * Two ways to show a preview:
 * - hover (mouse only, a convenience): shows the site while the pointer is on
 *   its marker or the preview, and goes away when it leaves.
 * - pinned (click, tap, Enter or Space): stays until dismissed. This is the
 *   way that works for touch and keyboard, so nothing depends on hover.
 *
 * A pinned site wins over a hovered one, so moving the mouse never replaces
 * what someone chose to keep open.
 */
export interface PreviewState {
  hovered: string | null
  pinned: string | null
}

export type PreviewAction =
  | { type: 'hover'; slug: string }
  | { type: 'unhover' }
  /** Activate a marker: pins it, or unpins it when it is already pinned. */
  | { type: 'toggle-pin'; slug: string }
  /** Escape, the Close button, an outside press, focus leaving the preview. */
  | { type: 'dismiss' }

export const initialPreviewState: PreviewState = { hovered: null, pinned: null }

export function previewReducer(
  state: PreviewState,
  action: PreviewAction,
): PreviewState {
  switch (action.type) {
    case 'hover':
      return state.hovered === action.slug
        ? state
        : { ...state, hovered: action.slug }
    case 'unhover':
      return state.hovered === null ? state : { ...state, hovered: null }
    case 'toggle-pin':
      return state.pinned === action.slug
        ? { hovered: null, pinned: null }
        : { hovered: null, pinned: action.slug }
    case 'dismiss':
      return state.hovered === null && state.pinned === null
        ? state
        : initialPreviewState
  }
}

/** The site whose preview is on screen, if any. */
export function visibleSlug(state: PreviewState): string | null {
  return state.pinned ?? state.hovered
}
