# Campsite images: provenance and processing

These images are **illustrative, AI-generated artwork** for the fictional
"Pinecrest Hollow" campground. They are not photographs of a real place.

## Provenance

- **Generator:** Codex. No model version is recorded.
- **Generated on:** 4 December 2026.
- **Source files** (full-size PNGs, kept **outside this repository** in the
  separate asset folder `campground-reservation-assets`):
  `aspen-bend.png`, `cedar-nook.png`, `fern-hollow.png`, `lakeview-point.png`,
  `owls-perch.png`, `pine-ridge.png`, `quiet-hollow.png`,
  `trailhead-pull-through.png`.
- Prompts are not recorded.
- `homepage-concept.png`, also in that folder, is a design reference only. It is
  not used on the site and is not in this repository.

## What is in this folder

Two derived WebP files per campsite, named `<slug>-<width>.webp`:

| Width | Use                                    |
| ----- | -------------------------------------- |
| 640   | Cards and small screens                |
| 1200  | Detail pages and larger/denser screens |

Six sources are 16:9 (1672x941) and two are 3:2 (1536x1024: `cedar-nook`,
`pine-ridge`). The derived files **keep the source aspect ratio**; nothing is
cropped in the files. Cards (3:2) and detail banners (16:9) are cropped in CSS
with `object-fit: cover` and the per-site focal point in
`src/lib/siteImages.ts`, so crops can change without re-exporting images.

## How they were made

From the original PNGs, with `cwebp` 1.3.0 (libwebp):

```sh
cwebp -quiet -q 75 -m 6 -resize 640 0  original.png -o <slug>-640.webp
cwebp -quiet -q 75 -m 6 -resize 1200 0 original.png -o <slug>-1200.webp
```

Lossy, quality 75, no metadata. Together the 16 files are about 1.8 MB; the
originals are about 27 MiB.

## Rules

- Keep the slug in the filename identical to the site's `slug`.
- Add or change an image by editing this folder and `src/lib/siteImages.ts`
  together; a test checks that they agree.
- Alt text describes only what the picture shows. It is not evidence that a
  campsite has any feature (see the manifest).
