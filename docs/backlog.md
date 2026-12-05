# Backlog (captured, not started)

## Consistent campsite cards (homepage and listing)

**Request:** the homepage's featured cards and the `/sites` listing cards should
look the same: both show the short description and the "View details" cue.
Keep the homepage's manual featured selection (`FEATURED_SLUGS`) and the
listing's date-based subtotal and filter behavior.

**Status:** done. `SiteCard` always shows the description and the cue, and the
subtotal and cue share one footer pinned to the card bottom. Checked at 375 px
and desktop widths (listing with and without dates, homepage, a temporary long
description); descriptions stay unclamped. A clamp remains an option if real
content makes cards too tall.

**Proposed change**

1. Remove the `showDescription` prop from `SiteCard` and `showDescriptions` from
   `SiteGrid`, and `FeaturedSites` stops passing it. Every card always shows the
   description and the cue. One variant means no way for the two pages to drift
   apart again.
2. Fix the bottom of the card. Today the subtotal block (`.estimate`) and the cue
   (`.cue`) each use `margin-top: auto`; with both present the free space would
   be split between them. Wrap them in one footer that has the single `auto`
   margin: the subtotal (only when valid dates are searched) above the cue, both
   pinned to the card bottom so they line up across a row.
3. Keep unchanged: the single stretched link, `aria-hidden` on the visual cue,
   the link search (dates and filters), the grid (`minmax(17rem, 1fr)`) and the
   subtotal logic.

**Tradeoff to decide:** listing cards become taller, so fewer fit on screen when
scanning eight sites. The alternative is a clamp (for example three lines, with
the full text on the detail page); a clamp hides text, so I would only add it if
the unclamped cards look too tall.

**Review plan:** check 320 px, about 390 px and desktop widths; the listing with
no dates, with dates (subtotal) and with filters; and a temporary long
description (several sentences) in a scratch copy of the data to see row heights,
wrapping and alignment, without committing it. Run typecheck, lint, format check
and tests. The existing 235 tests do not render components; component tests
would need React Testing Library and jsdom, which need your approval first.
