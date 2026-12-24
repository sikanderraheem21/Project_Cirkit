# Cirkit identity

[View the brand sheet](../brand-exports/Cirkit.png) · [Compare motion frames](../brand-exports/Comparison.png)

Cirkit joins a circuit and a kit. The jumper wire makes the c. Its two sleeves connect to the resistor-bearing k, closing the circuit. The full lowercase name opens from those same parts. The three bands, two contact points and square i dots are part of the drawing.

## Choosing artwork

| Surface                              | Asset             | Recommended width              |
| ------------------------------------ | ----------------- | ------------------------------ |
| Header, landing page, future sign-in | Wordmark          | 108 px or more                 |
| Simulator, narrow navigation         | Mark              | 36 px preferred, 28 px minimum |
| Browser                              | Dedicated favicon | 16 or 32 px                    |
| Motion demonstration                 | AnimatedLogo      | 320 px or more                 |

These are implementation recommendations. At 16 px the silhouette survives but separate resistor bands do not. Leave at least one connector sleeve height (14 drawing units) clear around the visible art. Use the supplied maskable icons for adaptive cropping.

Use `ink` outlines, `paper` sleeves and `lime` contacts, dots and resistor on light surfaces. The colour values live in `app/globals.css` under `@theme`. On dark surfaces swap `ink` and `paper` and keep `lime`. Use pure black or white for one-colour output. Transparent cutouts keep component interiors clear in those versions. Never stretch, mirror, retype, rotate, add shadows, change the band spacing or recolour parts independently.

The wordmark is drawn entirely with paths, so it needs no font. The typefaces for everything else are unchanged: see [the interface brief](brief.md).

## Components

Import from `@/components/layout/logo`. Width is in CSS pixels. All three components accept size, onDark, className and label. Logo remains an alias for Wordmark.

```tsx
<Wordmark size={108} label="Cirkit" />
<LogoMark onDark size={36} />
<AnimatedLogo size={320} className="mx-auto" />
```

Keep the picture LTR in both languages. Use an empty label inside a link already named Cirkit. Provide the product name when the artwork stands alone. Keep navigation static. The tokens gallery demonstrates the six-second loop. Native picture selects animation only with no reduced-motion preference. Its default is a static wordmark. Do not insert a waiting screen for branding.

## Motion

The approved silent 1920 × 1080 MP4 is preserved byte for byte in `scripts/brand/Cirkit.mp4`. Each cycle samples 360 frames at 60 fps. Time folds around 3 seconds. The mark holds through 0.78 s, disconnects over 1.22 s, and the camera adjusts from 1.16 to 2.26 s. The i, r, i and t start at 1.32, 1.46, 1.68 and 1.81 s. The name holds from 2.33 through 3.67 s. Reverse motion closes the contacts at 5.22 s. All transitions use the original quintic easing. The SVG interpolates sampled transforms and opacity. GIF uses 25 fps for compatibility. WebM alpha requires a compatible decoder.

## Files and regeneration

- `scripts/brand/export.py` owns the paths, palette, timeline and export sizes. They were transcribed from `m.c`, the short Core Graphics program that drew the approved film. That file is not in this repo. Edit geometry only in master(). The Swift helper draws the supplied paths through Core Graphics.
- `public/brand/{mark,wordmark,motion}` contains light and dark SVGs. `public/brand/icons` holds browser, Android and PWA images.
- `app/` provides the Next.js icon, ICO, Apple touch icon, manifest and social cards with alt text. The manifest is maintained separately.
- `brand-exports/` holds vector PDFs, monochrome SVGs, transparent PNGs and WebPs, profile image, motion files and review sheets. Keep this folder outside public. The review sheets are snapshots, separate from the exporter.

On a trusted macOS workstation with Apple Swift, Python 3.9+ and FFmpeg with libvpx-vp9, libwebp and libwebp_anim, review the scripts and obtain local execution clearance first. From the project root run

```sh
python3 -I scripts/brand/export.py
```

The script overwrites generated artwork and uses temporary PNGs. It preserves the original film. Check opening, emergence, hold and return against the approved film before replacing published artwork. Review light and dark placements, reduced motion, both locales and the browser tab on a running build.

## What vendor documentation says

Checked 2026-12-24 against the installed Next.js 16.5.3 guides and official references.

- Next.js discovers [icons](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons), [manifest](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/manifest) and [social images](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/opengraph-image) by filename. Verify the deployed canonical host and generated image URLs when publishing.
- Apple [Core Graphics](https://developer.apple.com/documentation/coregraphics/cgcontext) draws paths into bitmap and PDF contexts. ImageIO writes the PNGs. See the platform SDK headers for the local function declarations.
- [SVG animation](https://www.w3.org/TR/SVG11/animate.html) supports timed transform values. [FFmpeg](https://ffmpeg.org/ffmpeg.html) input options precede the input. [WebP ANMF](https://developers.google.com/speed/webp/docs/riff_container) uses 24-bit millisecond frame delays. Final hold rounding is corrected to total 6000 ms.
