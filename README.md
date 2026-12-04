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

Open `http://localhost:4177/webapp/?tool=images&sample=1` and change `tool` to `figma`, `type`, `metadata`, `contact`, `palette`, `rename`, or `handoff` before importing into html.to.design.

## Tools

- Image bench: convert, compress, resize, strip metadata, export WebP/AVIF/JPEG/PNG/TIFF, and create DDNC shop image sets with portrait and landscape outputs
- Batch renamer: clean names, sequence files, and apply a Figma export preset
- Figma reader: import Universal Figma JSON Exporter files and extract CSS variables, text reports, clean JSON, and SVG icons
- Palette puller: extract image colors and copy CSS variables
- Type cabinet: inspect fonts, preview custom text, convert TTF/OTF to webfonts, and generate `@font-face` snippets
- Contact sheet: create review sheets as PNG, JPG, or PDF with web/print resolution, light/dark backgrounds, and selectable BW/C41/E6/DIGITAL frame treatments
- Handoff pack: sort selected files into a production-ready folder and ZIP
- Metadata: inspect dimensions, color, EXIF, camera, lens, and file weight; write film-scan metadata through ExifTool when available
- Washer (from the former standalone Washer app): read every hidden tag with ExifTool, flag code-like values (script tags, shell calls, `eval(`, base64, prompt-injection phrasing) and GPS, then write a `-washed` copy beside the original without re-encoding pixels. Optionally keeps the ICC profile, orientation, and copyright/creator. Needs ExifTool (`brew install exiftool`); the app looks in `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, or a location you pick
