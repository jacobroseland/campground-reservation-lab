import { describe, expect, it } from 'vitest'
import {
  initialPreviewState,
  previewReducer,
  visibleSlug,
  type PreviewAction,
  type PreviewState,
} from './mapPreview'

const run = (actions: PreviewAction[], from = initialPreviewState) =>
  actions.reduce(previewReducer, from)

describe('previewReducer', () => {
  it('shows nothing at first', () => {
    expect(visibleSlug(initialPreviewState)).toBeNull()
  })

  it('hover shows a site and leaving hides it', () => {
    const hovered = run([{ type: 'hover', slug: 'a' }])
    expect(visibleSlug(hovered)).toBe('a')
    expect(visibleSlug(previewReducer(hovered, { type: 'unhover' }))).toBeNull()
  })

  it('a pinned site stays when the pointer leaves', () => {
    const state = run([
      { type: 'toggle-pin', slug: 'a' },
      { type: 'hover', slug: 'a' },
      { type: 'unhover' },
    ])
    expect(visibleSlug(state)).toBe('a')
  })

  it('a pinned site wins over hovering another marker', () => {
    const state = run([
      { type: 'toggle-pin', slug: 'a' },
      { type: 'hover', slug: 'b' },
    ])
    expect(visibleSlug(state)).toBe('a')
  })

  it('activating the pinned marker again closes it', () => {
    const state = run([
      { type: 'toggle-pin', slug: 'a' },
      { type: 'toggle-pin', slug: 'a' },
    ])
    expect(state).toEqual(initialPreviewState)
  })

  it('activating another marker replaces the pinned one', () => {
    const state = run([
      { type: 'toggle-pin', slug: 'a' },
      { type: 'toggle-pin', slug: 'b' },
    ])
    expect(state).toEqual({ hovered: null, pinned: 'b' })
  })

  it('dismiss (Escape, Close, outside press) clears both', () => {
    const state: PreviewState = { hovered: 'b', pinned: 'a' }
    expect(previewReducer(state, { type: 'dismiss' })).toEqual(
      initialPreviewState,
    )
  })

  it('returns the same state object when nothing changes', () => {
    expect(previewReducer(initialPreviewState, { type: 'dismiss' })).toBe(
      initialPreviewState,
    )
    expect(previewReducer(initialPreviewState, { type: 'unhover' })).toBe(
      initialPreviewState,
    )
  })
})
