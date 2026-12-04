# ReproKit 2.0.0

Designer production toolkit for image conversion, compression, resizing, file renaming, palette extraction, typography inspection, contact sheets, metadata washing, Figma JSON extraction, and handoff packs.

The 2.0 interface follows the Figma file "ReproKit 2.0 — Redesign": a grouped tool rail, the stage, and a full-height job ticket.

## Run during development

```sh
npm install
npm start
```

## Build installer

```sh
npm run dist
```

The installer is created at `release/ReproKit-2.0.0.dmg`.

## Web preview for Figma reskin

> Pre-2.0. `webapp/index.html` still carries the 1.5 markup and does not load the 2.0 renderer.

The browser preview lives at `webapp/` and reuses the app renderer with a browser-safe shim.

```sh
python3 -m http.server 4177
```

Open `http://localhost:4177/webapp/?tool=images&sample=1` and change `tool` to `type`, `metadata`, `contact`, `palette`, `rename`, or `handoff` before importing into html.to.design.

## Tools

The rail is grouped into three sections.

### Darkroom

- Image bench: convert, compress, resize, strip metadata, export WebP/AVIF/JPEG/PNG/TIFF, and create DDNC shop image sets with portrait and landscape outputs
- Washer (from the former standalone Washer app): read every hidden tag with ExifTool, flag code-like values (script tags, shell calls, `eval(`, base64, prompt-injection phrasing) and GPS, then write a `-washed` copy beside the original without re-encoding pixels. Optionally keeps the ICC profile, orientation, and copyright/creator. Needs ExifTool (`brew install exiftool`); the app looks in `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, or a location you pick
- Contact sheet: create review sheets as PNG, JPG, or PDF with web/print resolution, light/dark backgrounds, and selectable BW/C41/E6/DIGITAL frame treatments
- Metadata: inspect dimensions, color, EXIF, camera, lens, and file weight; write film-scan metadata through ExifTool when available

### Design

- Photocopy Hell: turns any image into a tired xerox — crushed blacks, toner specks, drum streaks, dark edges and a slight skew; more generations, more damage
- Halftone: one-ink or CMYK halftone with dot, square or line screens at any cell size and angle; exports PNG, SVG (every dot a vector) or both
- Paper this: spot-colour print engine (includes Rizzo, the risograph effect). Splits images or SVG vectors into up to three inks, then prints them off-register with ink bleed, paper stock, texture and grain. Presets for riso, letterpress, screenprint and newsprint
- Dither: Atkinson, Floyd–Steinberg, ordered or threshold dithering into 1-bit or small retro palettes, with chunky pixel sizes
- Duotone: maps an image to a shadow ink and a highlight ink, with presets or custom colours
- Type cabinet: inspect fonts, preview custom text, convert TTF/OTF to webfonts, and generate `@font-face` snippets
- Palette puller: extract image colors and copy CSS variables

### Dev

- Batch renamer: clean names, sequence files, and apply a Figma export preset
- Handoff pack: sort selected files into a production-ready folder and ZIP
- Icon maker: one SVG or square PNG becomes web favicons (ICO, PNGs, manifest and a `<head>` snippet), an iOS 1024 px icon, Android mipmaps and a macOS `.icns` with its iconset; padding, corner radius and background fill
- SVG cleaner: SVGO with safe defaults (viewBox always kept) and options for precision, multipass, keeping IDs, removing width/height, currentColor and pretty print; writes a `.min.svg` copy and can copy the markup
