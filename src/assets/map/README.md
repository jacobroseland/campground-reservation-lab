# Campground map image: provenance and processing

`camp-map-*.webp` is an **illustrative, AI-generated illustration** of the
fictional "Pinecrest Hollow" campground. It is not a survey or a photograph of
a real place.

## Provenance

- **Generator:** Codex. No model version is recorded.
- **Generated on:** 5 December 2026.
- **Source file** (full-size PNG, 1536x1024, about 3.9 MB, kept **outside this
  repository**): `exec-a74bf41c-30a9-4ed5-8544-a37030838373.png`, in the Codex
  generated-images folder on the author's machine.
- Prompt not recorded.

## What the picture means

Which campsite sits in which clearing is a layout chosen for this project (see
`src/lib/campMap.ts`). Everything else drawn (picnic tables, fire rings, the
dock, waterfall, bridge, overlook, trails, the gate) is **proposed fictional
scenery, not a confirmed amenity**. Campsite facts come from the site data, not
from the picture. The site shows this disclaimer next to the map.

## Files

| File                 | Width | Use                                          |
| -------------------- | ----- | -------------------------------------------- |
| `camp-map-640.webp`  | 640   | Homepage preview on small screens            |
| `camp-map-1200.webp` | 1200  | Default                                      |
| `camp-map-1536.webp` | 1536  | Large and high-density screens (source size) |

The aspect ratio (3:2) is the source's; nothing is cropped in the files.

## How they were made

```sh
cwebp -quiet -q 75 -m 6 -resize 640 0  source.png -o camp-map-640.webp
cwebp -quiet -q 75 -m 6 -resize 1200 0 source.png -o camp-map-1200.webp
cwebp -quiet -q 75 -m 6 -resize 1536 0 source.png -o camp-map-1536.webp
```

cwebp 1.3.0 (libwebp), lossy, quality 75, no metadata. About 82 KB, 234 KB and
418 KB.

## Rules

- Marker positions are pixels in the **1536x1024** source and are checked
  against the artwork by `src/lib/campMap.test.ts`. If the image is ever
  replaced or re-cropped, re-measure them; the test's artwork boxes will fail
  until you do.
