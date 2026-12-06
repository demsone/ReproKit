/* ReproKit 2.0 renderer — rail + stage + job ticket.
   Washer (formerly a standalone SwiftUI app) lives here as tool WSH. */

const ICON_PATHS = {
  retouch: '<path d="M2.75 4.75H17.25V15.25H2.75V4.75Z"/><circle cx="9" cy="10" r="2.75"/><path d="M11 12L14 15"/>',
  grain: '<path d="M2.75 4.75H17.25V15.25H2.75V4.75Z"/><path d="M6 8.5H6.01M9.5 11.5H9.51M13.5 8H13.51M12.5 12.5H12.51M7 12.25H7.01M10.5 7.5H10.51"/>',
  dust: '<path d="M10 2.75V6.5M10 13.5V17.25M2.75 10H6.5M13.5 10H17.25"/><path d="M5.5 5.5L6.75 6.75M13.25 13.25L14.5 14.5M14.5 5.5L13.25 6.75M6.75 13.25L5.5 14.5"/>',
  "image-bench": '<path d="M2.75 5.75H14.25V16.25H2.75V5.75Z"/><path d="M5.75 2.75H17.25V13.25"/><path d="M2.75 14L6.25 10.5L8.75 13L10.5 11.25L14.25 15"/>',
  renamer: '<path d="M2.75 5.75H10.75M2.75 10H12.25M2.75 14.25H8.75"/><path d="M15.5 3.75V16.25M13.75 3.75H17.25M13.75 16.25H17.25"/>',
  palette: '<path d="M2.75 3.75H6.75V16.25H2.75V3.75Z"/><path d="M8 3.75H12V16.25H8V3.75Z"/><path d="M13.25 3.75H17.25V16.25H13.25V3.75Z"/><path d="M2.75 8.25H6.75M8 8.25H12M13.25 8.25H17.25"/>',
  type: '<path d="M3.75 5.75V3.75H16.25V5.75"/><path d="M10 3.75V16.25M7.25 16.25H12.75"/>',
  "contact-sheet": '<path d="M2.75 3.75H17.25V16.25H2.75V3.75Z"/><path d="M2.75 6.75H17.25M2.75 13.25H17.25M10 6.75V13.25"/><path d="M4.75 5.25H6.25M9.25 5.25H10.75M13.75 5.25H15.25M4.75 14.75H6.25M9.25 14.75H10.75M13.75 14.75H15.25"/>',
  metadata: '<path d="M2.75 2.75H10.25L17.25 9.75L9.75 17.25L2.75 10.25V2.75Z"/><path d="M6 6H8V8H6V6Z"/>',
  handoff: '<path d="M2.25 3.75H17.75V7H2.25V3.75Z"/><path d="M3.25 7V16.25H16.75V7"/><path d="M8 10.25H12"/>',
  washer: '<path d="M2.75 3.75H17.25V16.25H2.75V3.75Z"/><path d="M2.75 10.25C3.95 10.25 3.95 9 5.15 9C6.35 9 6.35 10.25 7.55 10.25C8.75 10.25 8.75 9 10 9C11.25 9 11.2 10.25 12.4 10.25C13.6 10.25 13.6 9 14.8 9C16 9 16 10.25 17.25 10.25"/><path d="M2.75 13.5C3.95 13.5 3.95 12.25 5.15 12.25C6.35 12.25 6.35 13.5 7.55 13.5C8.75 13.5 8.75 12.25 10 12.25C11.25 12.25 11.2 13.5 12.4 13.5C13.6 13.5 13.6 12.25 14.8 12.25C16 12.25 16 13.5 17.25 13.5"/>',
  photocopy: '<path d="M2.75 8.25H17.25V14.25H2.75V8.25Z"/><path d="M5.25 8.25V3.75H14.75V8.25"/><path d="M5.25 14.25V16.75H14.75V14.25"/><path d="M5.25 11.25H14.75"/>',
  halftone: '<circle cx="4.5" cy="4.5" r="1.75"/><circle cx="10" cy="4.5" r="1.25"/><circle cx="15.5" cy="4.5" r=".75"/><circle cx="4.5" cy="10" r="1.25"/><circle cx="10" cy="10" r=".75"/><circle cx="4.5" cy="15.5" r=".75"/><circle cx="10" cy="15.5" r=".4"/><circle cx="15.5" cy="10" r=".4"/>',
  "paper-print": '<path d="M2.75 4.75H12.25V14.25H2.75V4.75Z"/><path d="M7.75 5.75H17.25V15.25H7.75" stroke-dasharray="2 1.5"/>',
  dither: '<path d="M2.75 2.75H17.25V17.25H2.75V2.75Z"/><path d="M2.75 6.375H6.375V2.75M10 2.75V6.375H13.625V2.75M6.375 10H10V6.375M13.625 10H17.25M2.75 13.625H6.375V10M10 13.625H13.625V10M6.375 17.25V13.625H10V17.25M13.625 13.625H17.25"/>',
  duotone: '<circle cx="10" cy="10" r="7.25"/><path d="M10 2.75A7.25 7.25 0 0 0 10 17.25Z" fill="currentColor"/>',
  "icon-maker": '<path d="M5.75 2.75H14.25C15.9 2.75 17.25 4.1 17.25 5.75V14.25C17.25 15.9 15.9 17.25 14.25 17.25H5.75C4.1 17.25 2.75 15.9 2.75 14.25V5.75C2.75 4.1 4.1 2.75 5.75 2.75Z"/><path d="M7.25 10H12.75M10 7.25V12.75"/>',
  "svg-cleaner": '<path d="M6.75 5.25L2.75 10L6.75 14.75"/><path d="M13.25 5.25L17.25 10L13.25 14.75"/><path d="M11.25 4.25L8.75 15.75"/>',
  glossary: '<path d="M3.75 2.75H14.25C15.35 2.75 16.25 3.65 16.25 4.75V17.25H5.75C4.65 17.25 3.75 16.35 3.75 15.25V2.75Z"/><path d="M3.75 15.25C3.75 14.15 4.65 13.25 5.75 13.25H16.25"/><path d="M7.25 6.25H12.75M7.25 9.25H11"/>',
  builder: '<path d="M2.75 2.75H8.25V8.25H2.75V2.75Z"/><path d="M11.75 2.75H17.25V8.25H11.75V2.75Z"/><path d="M2.75 11.75H8.25V17.25H2.75V11.75Z"/><path d="M14.5 11.25V17.75M11.25 14.5H17.75"/>',
  markdown: '<path d="M2.75 4.75H17.25V15.25H2.75V4.75Z"/><path d="M5.25 12.5V7.5L7.5 10L9.75 7.5V12.5"/><path d="M13.5 7.5V12.5M11.75 10.75L13.5 12.5L15.25 10.75"/>',
  plus: '<path d="M10 4V16M4 10H16"/>',
  close: '<path d="M5.5 5.5L14.5 14.5M14.5 5.5L5.5 14.5"/>',
  check: '<path d="M4 10.5L7.75 14.25L16 6"/>',
  folder: '<path d="M2.75 4.75H7.75L9.5 6.75H17.25V16.25H2.75V4.75Z"/>',
  "arrow-right": '<path d="M3.5 10H16M11.75 14.25L16 10L11.75 5.75"/>',
  alert: '<path d="M10 3.25L17.25 16.25H2.75L10 3.25Z"/><path d="M10 8.25V11.75M10 13.75V14.25"/>',
  reveal: '<path d="M16.25 9V3.75H11M16.25 3.75L9.5 10.5"/><path d="M8 4.75H3.75V16.25H15.25V12"/>',
  drop: '<path d="M10 2.75V12.25M13.75 8.5L10 12.25L6.25 8.5"/><path d="M2.75 12.75V16.25H17.25V12.75"/>'
};

function icon(name) {
  return `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

const GROUPS = [
  { label: "Darkroom", tools: ["editor", "images", "washer", "contact", "metadata", "grain", "dust"] },
  { label: "Design", tools: ["photocopy", "halftone", "paper", "dither", "duotone", "type", "palette"] },
  { label: "Dev", tools: ["markdown", "rename", "handoff", "icons", "svgclean", "glossary", "builder"] }
];

const IMAGE_CHIPS = ["JPG", "PNG", "TIFF", "HEIC", "WEBP", "AVIF"];

const tools = [
  { id: "editor", code: "RTC", icon: "retouch", name: "Retouch", title: "Fix a photograph", kicker: "Import, fix, compare, save", accept: "photos", action: "Fix", noun: "photo", drop: "Drop a photo to retouch", hint: "Refocus, sharpen, denoise, bust dust, recover tones, straighten, restore, upscale or make it print ready. Every fix is a new version you can compare; the original is never touched.", chips: ["JPG", "TIFF", "PNG", "HEIC", "RAW"] },
  { id: "grain", code: "GRN", icon: "grain", name: "Grain & film", effect: true, title: "Give photos a film look", kicker: "Film stocks and grain", accept: "images", action: "Add grain", noun: "photo", perFile: true, drop: "Drop photos", hint: "A film stock's colour and contrast with real-looking grain, halation and vignette, at full resolution.", chips: ["JPG", "TIFF", "PNG"] },
  { id: "dust", code: "DST", icon: "dust", name: "Dust buster", effect: true, title: "Clean dust off scans", kicker: "Specks, hairs and scratches", accept: "images", action: "Bust dust", noun: "scan", perFile: true, drop: "Drop film or print scans", hint: "Finds dust specks, hairs and small scratches and fills each from its surroundings, grain and all. Nothing is redrawn.", chips: ["TIFF", "JPG", "PNG"] },
  { id: "images", code: "IMG", icon: "image-bench", name: "Image bench", title: "Make web-ready exports", kicker: "Convert, compress, resize", accept: "images", action: "Process images", noun: "image", perFile: true, drop: "Drop images on the bench", hint: "Convert, compress and resize in one pass. Originals are never touched.", chips: IMAGE_CHIPS },
  { id: "contact", code: "SHT", icon: "contact-sheet", name: "Contact sheet", title: "Make a review sheet", kicker: "Photo selects", accept: "images", action: "Create sheet", noun: "frame", drop: "Drop a roll of frames", hint: "Drop a folder of scans or pick frames. They are laid out in film-strip frames with EXIF captions.", chips: ["JPG", "PNG", "TIFF", "WEBP"] },
  { id: "palette", code: "COL", icon: "palette", name: "Palette puller", title: "Extract colours from an image", kicker: "Colour sampling", accept: "images", action: "Pull palette", noun: "image", drop: "Drop one image to sample", hint: "One image at a time gives the cleanest swatches — copy-ready HEX, RGB and CSS variables.", chips: IMAGE_CHIPS },
  { id: "metadata", code: "EXF", icon: "metadata", name: "Metadata", title: "Inspect or write film-scan data", kicker: "EXIF and film notes", accept: "images", action: "Inspect images", noun: "image", drop: "Drop scans or exports", hint: "Read camera details, or write camera, lens, film, ISO and exposure into the files.", chips: ["JPG", "TIFF", "PNG", "HEIC"] },
  { id: "washer", code: "WSH", icon: "washer", name: "Washer", title: "Wash metadata out of images", kicker: "Inspect and strip hidden data", accept: "washer", action: "Wash files", noun: "file", perFile: true, drop: "Drop images to wash", hint: "Washer reads every hidden tag first. Nothing changes until you wash.", chips: ["JPG", "PNG", "HEIC", "TIFF", "WEBP"] },
  { id: "photocopy", code: "XRX", icon: "photocopy", name: "Photocopy Hell", effect: true, title: "Run it through a tired copier", kicker: "Xerox and toner", accept: "art", action: "Export copies", noun: "image", perFile: true, drop: "Drop images to photocopy", hint: "Tune the copy live on the bench, then export. Crushed blacks, toner grit, drum streaks. More generations, more damage.", chips: ["JPG", "PNG", "TIFF", "SVG"] },
  { id: "halftone", code: "HTN", icon: "halftone", name: "Halftone", effect: true, title: "Turn tones into dots", kicker: "Halftone screens", accept: "art", action: "Make halftone", noun: "image", perFile: true, drop: "Drop images to screen", hint: "One ink or CMYK, with dot, square or line screens. SVG output keeps every dot vector.", chips: ["JPG", "PNG", "TIFF", "SVG"] },
  { id: "paper", code: "INK", icon: "paper-print", name: "Paper this", effect: true, title: "Print it in spot colour", kicker: "Riso, letterpress, screenprint", accept: "art", action: "Print it", noun: "image", perFile: true, drop: "Drop artwork or vectors", hint: "Splits the art into up to three inks, then prints them off-register with ink bleed and paper texture.", chips: ["SVG", "PNG", "JPG", "TIFF"] },
  { id: "dither", code: "DTH", icon: "dither", name: "Dither", effect: true, title: "Dither to a tiny palette", kicker: "1-bit and retro palettes", accept: "art", action: "Dither", noun: "image", perFile: true, drop: "Drop images to dither", hint: "Atkinson, Floyd–Steinberg or ordered dithering into 1-bit or a small palette, with chunky pixels if you want them.", chips: ["JPG", "PNG", "TIFF", "SVG"] },
  { id: "duotone", code: "DUO", icon: "duotone", name: "Duotone", effect: true, title: "Map an image to two inks", kicker: "Two-colour tone", accept: "art", action: "Make duotone", noun: "image", perFile: true, drop: "Drop images", hint: "Shadows take the dark ink and highlights the light one. Pick a pairing or set your own.", chips: ["JPG", "PNG", "TIFF", "SVG"] },
  { id: "type", code: "TYP", icon: "type", name: "Type cabinet", title: "Preview, inspect and convert fonts", kicker: "Typography", accept: "fonts", action: "Inspect fonts", noun: "font", drop: "Drop font files", hint: "Inspect names, weights and formats, preview a line, and convert TTF/OTF to WOFF.", chips: ["OTF", "TTF", "WOFF", "WOFF2"] },
  { id: "icons", code: "ICO", icon: "icon-maker", name: "Icon maker", title: "Make every app icon from one image", kicker: "Favicons and app icons", accept: "art", action: "Make icons", noun: "icon set", perFile: true, drop: "Drop a logo or icon (SVG or 1024 px PNG)", hint: "Favicons with a manifest, iOS, Android and macOS (.icns) icons from one square artwork.", chips: ["SVG", "PNG", "JPG"] },
  { id: "svgclean", code: "SVG", icon: "svg-cleaner", name: "SVG cleaner", title: "Clean and shrink SVGs", kicker: "Optimise vectors", accept: "svg", action: "Clean SVGs", noun: "SVG", perFile: true, drop: "Drop SVG files", hint: "Strips editor junk, rounds numbers and merges paths. Writes a .min.svg copy; originals stay put.", chips: ["SVG"] },
  { id: "rename", code: "REN", icon: "renamer", name: "Batch renamer", title: "Clean production filenames", kicker: "Asset naming", accept: "all", action: "Rename files", noun: "file", drop: "Drop files to rename", hint: "Any file type. Use the Figma preset for exported frames and slices.", chips: ["ANY FILE"] },
  // Markdown has no bench either: src/renderer/markdown.js draws it.
  { id: "markdown", code: "MD", icon: "markdown", name: "Markdown", view: true, title: "Write Markdown", kicker: "Open, write, save, AI writer", accept: "none", action: "Save", noun: "document", drop: "", hint: "", chips: [] },
  // Glossary and Builder come from Style Foundry. They have no bench: src/renderer/stylefoundry.js draws them.
  { id: "glossary", code: "GLO", icon: "glossary", name: "Glossary", isNew: true, view: true, title: "Learn the design styles", kicker: "51 styles for art direction", accept: "none", action: "Random style", noun: "style", drop: "", hint: "", chips: [] },
  { id: "builder", code: "BLD", icon: "builder", name: "Builder", isNew: true, view: true, title: "Fuse styles into art direction", kicker: "Brief, prompt, Figma", accept: "none", action: "Write prompt", noun: "style", drop: "", hint: "", chips: [] },
  { id: "handoff", code: "ZIP", icon: "handoff", name: "Handoff pack", title: "Package a delivery folder", kicker: "Production handoff", accept: "all", action: "Create pack", noun: "file", drop: "Drop the delivery files", hint: "Images, fonts, PDFs, docs and assets are sorted into folders and zipped with a README.", chips: ["ANY FILE"] }
];

const TOOL_NUMBER = new Map(GROUPS.flatMap((group) => group.tools).map((id, index) => [id, String(index + 1).padStart(2, "0")]));

const WASHER_EXTENSIONS = new Set(["jpg", "jpeg", "png", "heic", "heif", "tif", "tiff", "webp"]);
const PHOTO_EXTENSIONS = new Set(["jpg", "jpeg", "png", "tif", "tiff", "webp", "heic", "heif", "avif", "nef", "nrw", "cr2", "cr3", "crw", "arw", "srf", "sr2", "raf", "orf", "rw2", "pef", "dng", "3fr", "iiq", "erf", "mos", "mrw", "x3f", "srw", "rwl"]);
const BROWSER_IMAGES = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp"]);

const filmStocks = [
  "No change", "Custom...", "Agfa APX 100", "Agfa Optima 100", "Agfa Ultra 100", "Foma Fomapan 400 Action", "Fujifilm 64T",
  "Fujifilm Fujicolor Superia X-TRA 400", "Fujifilm Neopan 100 Acros II", "Fujifilm NHG 400", "Fujifilm Pro 160H", "Fujifilm Pro 400H",
  "Fujifilm Pro 800Z", "Fujifilm Reala 100", "Harman Phoenix 160", "Ilford Delta 100", "Ilford Delta 400", "Ilford Delta 3200 / EI 1600",
  "Ilford HP5 Plus 400", "Ilford HP5 Plus / EI 100", "Ilford HP5 Plus / EI 640", "Ilford HP5 Plus / EI 1200", "Ilford HP5 Plus / EI 1600",
  "Ilford Ilfocolor", "Kentmere 400", "Kodak BW400CN", "Kodak Ektachrome 100", "Kodak Ektachrome 100 / cross processed", "Kodak Ektachrome 400",
  "Kodak Ektachrome 64T", "Kodak Ektachrome 64T / cross processed", "Kodak Ektar 100", "Kodak Gold 200", "Kodak Portra 160", "Kodak Portra 160 NC",
  "Kodak Portra 160 VC", "Kodak Portra 400", "Kodak Portra 400 NC", "Kodak Portra 400 VC", "Kodak Portra 800", "Kodak Professional 400UC",
  "Kodak Supra", "Kodak T-MAX 400 CN", "Kodak T-MAX / EI 1600", "Kodak Tri-X 320", "Kodak Tri-X 400", "Kodak Tri-X 400 / EI 1600",
  "Kodak Verichrome", "Kodak Verichrome Pan 50", "Kodak Vericolor II", "Konica Centuria", "Konica Pro 400"
];

const state = {
  activeTool: "images",
  files: [],
  fileInfo: new Map(),
  fileStatuses: new Map(),
  fileSourceTool: "",
  outputDir: "",
  washerOutputDir: "",
  busy: false,
  stopRequested: false,
  run: null,
  lastRun: null,
  resultCards: [],
  statusText: "Nothing run yet",
  exif: { found: false, checked: false, version: "", dir: "", path: "", looked: [] },
  washer: { inspections: new Map(), washes: new Map(), selected: "", filter: "all", inspecting: false },
  thumbs: new Map(),
  inspectCache: new Map(),
  copy: { file: "", seed: 11, source: null, sourceKey: "", cache: {}, key: "", timer: 0, busy: false, result: null, original: null, holding: false }
};

const routeParams = new URLSearchParams(window.location.search);
if (tools.some((tool) => tool.id === routeParams.get("tool"))) state.activeTool = routeParams.get("tool");

const $ = (selector) => document.querySelector(selector);
const el = {
  stage: $("#stage"),
  copyPanel: $("#copyPanel"),
  copyCanvas: $("#copyCanvas"),
  copyStatus: $("#copyStatus"),
  toolList: $("#toolList"),
  toolKicker: $("#toolKicker"),
  toolTitle: $("#toolTitle"),
  benchState: $("#benchState"),
  clearButton: $("#clearButton"),
  dropZone: $("#dropZone"),
  dropTitle: $("#dropTitle"),
  dropHint: $("#dropHint"),
  dropChips: $("#dropChips"),
  addButton: $("#addButton"),
  exifMissing: $("#exifMissing"),
  dropStrip: $("#dropStrip"),
  stripText: $("#stripText"),
  stripMeta: $("#stripMeta"),
  addMoreButton: $("#addMoreButton"),
  jobPanel: $("#jobPanel"),
  fileCount: $("#fileCount"),
  fileList: $("#fileList"),
  sheetPanel: $("#sheetPanel"),
  sheetMeta: $("#sheetMeta"),
  sheetPreview: $("#sheetPreview"),
  sheetCaption: $("#sheetCaption"),
  washerView: $("#washerView"),
  editorView: $("#editorView"),
  sfView: $("#sfView"),
  mdView: $("#mdView"),
  washerTally: $("#washerTally"),
  washerFileList: $("#washerFileList"),
  washerFilesMeta: $("#washerFilesMeta"),
  washerFilesFoot: $("#washerFilesFoot"),
  washerDetail: $("#washerDetail"),
  resultsPanel: $("#resultsPanel"),
  results: $("#results"),
  resultsEmpty: $("#resultsEmpty"),
  statusText: $("#statusText"),
  jobNo: $("#jobNo"),
  outputPath: $("#outputPath"),
  openOutputButton: $("#openOutputButton"),
  chooseOutputButton: $("#chooseOutputButton"),
  resetOutputButton: $("#resetOutputButton"),
  runLine: $("#runLine"),
  runLineRight: $("#runLineRight"),
  runProgress: $("#runProgress"),
  runProgressBar: $("#runProgressBar"),
  runButton: $("#runButton"),
  stopButton: $("#stopButton"),
  ticketHint: $("#ticketHint"),
  railExif: $("#railExif"),
  ticketExif: $("#ticketExif")
};

/* ---------- Helpers ---------- */

function activeTool() {
  return tools.find((tool) => tool.id === state.activeTool) || tools[0];
}

function basename(filePath) {
  return String(filePath || "").split(/[\\/]/).pop() || filePath;
}

function dirname(filePath) {
  const parts = String(filePath || "").split("/");
  parts.pop();
  return parts.join("/") || "/";
}

function stem(filePath) {
  const name = basename(filePath);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function extension(filePath) {
  const parts = basename(filePath).split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "file";
}

function tildify(filePath) {
  return String(filePath || "").replace(/^\/Users\/[^/]+/, "~");
}

function shortDir(filePath) {
  const dir = tildify(dirname(filePath));
  const parts = dir.split("/");
  return parts.length > 4 ? `${parts.slice(0, 2).join("/")}/…/${parts.slice(-2).join("/")}` : dir;
}

function percentChange(before, after) {
  if (!before) return "";
  const pct = Math.round((1 - after / before) * 100);
  if (pct === 0) return "±0%";
  return pct > 0 ? `-${pct}%` : `+${Math.abs(pct)}%`;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatClock(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatSeconds(ms) {
  return ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : formatClock(ms);
}

function fileUrl(filePath) {
  return `file://${filePath.split("/").map(encodeURIComponent).join("/")}`;
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === "class") node.className = value;
    else if (key === "html") node.innerHTML = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function stamp(text, tone = "neutral") {
  return h("span", { class: `stamp ${tone}` }, text);
}

function iconButton(name, label, onclick) {
  return h("button", { class: "icon-button", type: "button", "aria-label": label, title: label, html: icon(name), onclick });
}

function fileKind(filePath) {
  const ext = extension(filePath);
  if (["jpg", "jpeg", "png", "gif", "tif", "tiff", "bmp", "avif", "heic", "heif", "webp"].includes(ext)) return "images";
  if (["otf", "ttf", "woff", "woff2"].includes(ext)) return "fonts";
  if (ext === "json") return "json";
  if (ext === "svg") return "svg";
  return "all";
}

function acceptedByTool(filePath, tool = activeTool()) {
  if (tool.accept === "all") return true;
  if (tool.accept === "washer") return WASHER_EXTENSIONS.has(extension(filePath));
  if (tool.accept === "art") return ["images", "svg"].includes(fileKind(filePath));
  if (tool.accept === "svg") return fileKind(filePath) === "svg";
  if (tool.accept === "photos") return PHOTO_EXTENSIONS.has(extension(filePath));
  return fileKind(filePath) === tool.accept;
}

function expandKind(tool) {
  return tool.accept === "washer" ? "images" : tool.accept;
}

function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((node) => {
    if (!node.firstElementChild) node.innerHTML = icon(node.dataset.icon);
  });
}

function setStatusText(text) {
  state.statusText = text;
  el.statusText.textContent = text;
}

function nextJobNumber() {
  let value = 1;
  try {
    value = Number(localStorage.getItem("reprokit.jobNo") || "0") + 1;
    localStorage.setItem("reprokit.jobNo", String(value));
  } catch {
    // Job numbers are cosmetic.
  }
  renderJobNumber(value);
}

function renderJobNumber(value) {
  let number = value;
  if (!number) {
    try {
      number = Number(localStorage.getItem("reprokit.jobNo") || "0") + 1;
    } catch {
      number = 1;
    }
  }
  el.jobNo.textContent = `No. ${String(number).padStart(4, "0")}`;
}

/* ---------- Thumbnails ---------- */

function thumbNode(filePath, size = 96, className = "thumb") {
  const node = h("span", { class: className });
  const ext = extension(filePath);
  if (fileKind(filePath) !== "images") {
    node.textContent = ext.slice(0, 4);
    return node;
  }
  const key = `${filePath}@${size}`;
  const cached = state.thumbs.get(key);
  if (cached === "") {
    node.textContent = ext.slice(0, 4);
    return node;
  }
  const img = h("img", { alt: "", draggable: "false" });
  node.append(img);
  if (cached) {
    img.src = cached;
  } else {
    window.reprokit.thumbnail({ file: filePath, size }).then((uri) => {
      state.thumbs.set(key, uri || "");
      if (uri) img.src = uri;
      else if (BROWSER_IMAGES.has(ext)) img.src = fileUrl(filePath);
      else {
        img.remove();
        node.textContent = ext.slice(0, 4);
      }
    });
  }
  return node;
}

/* ---------- Files ---------- */

async function refreshFileInfo() {
  const missing = state.files.filter((filePath) => !state.fileInfo.has(filePath));
  if (missing.length) {
    const infos = await window.reprokit.fileInfo({ files: missing });
    infos.forEach((info) => state.fileInfo.set(info.path, info));
  }
  render();
}

async function addFiles(paths) {
  const tool = activeTool();
  if (!paths.length || tool.view) return;
  const expanded = await window.reprokit.expandPaths({ paths, kind: expandKind(tool) });
  const existing = new Set(state.files);
  const fresh = expanded.filter((filePath) => filePath && acceptedByTool(filePath, tool) && !existing.has(filePath));
  if (!fresh.length) {
    setStatusText(`No compatible files for ${tool.name}.`);
    render();
    return;
  }
  state.files = [...state.files, ...fresh];
  state.fileSourceTool = tool.id;
  state.lastRun = null;
  fresh.forEach((filePath) => state.fileStatuses.delete(filePath));
  render();
  refreshFileInfo();
  if (tool.id === "washer") inspectWasherFiles();
  if (tool.id === "contact") loadContactCaptions();
  if (tool.id === "editor") {
    dr.current = fresh[0];
    drOpen(fresh);
  }
}

function removeFile(filePath) {
  if (state.busy) return;
  state.files = state.files.filter((item) => item !== filePath);
  drForget([filePath]);
  state.fileStatuses.delete(filePath);
  state.washer.inspections.delete(filePath);
  state.washer.washes.delete(filePath);
  if (state.washer.selected === filePath) state.washer.selected = state.files[0] || "";
  if (!state.files.length) state.fileSourceTool = "";
  state.lastRun = null;
  render();
}

function clearAll() {
  if (state.busy || activeTool().view) return;
  const cleared = state.files;
  state.files = [];
  drForget(cleared);
  state.fileStatuses.clear();
  state.fileSourceTool = "";
  state.resultCards = [];
  state.lastRun = null;
  state.washer.inspections.clear();
  state.washer.washes.clear();
  state.washer.selected = "";
  setStatusText("Nothing run yet");
  render();
}

function switchTool(toolId) {
  if (state.busy || toolId === state.activeTool) return;
  state.activeTool = toolId;
  const tool = activeTool();
  if (tool.view) {
    render();
    el.stage.scrollTo({ top: 0 });
    return;
  }
  const dropped = state.files.filter((filePath) => !acceptedByTool(filePath, tool));
  state.files = state.files.filter((filePath) => acceptedByTool(filePath, tool));
  if (dropped.length) drForget(dropped);
  if (!state.files.length) state.fileSourceTool = "";
  state.fileStatuses.clear();
  state.resultCards = [];
  state.lastRun = null;
  state.washer.washes.clear();
  setStatusText("Nothing run yet");
  render();
  el.stage.scrollTo({ top: 0 });
  if (toolId === "washer") inspectWasherFiles();
  if (toolId === "contact") loadContactCaptions();
  if (toolId === "editor") {
    drLoadOnce();
    if (state.files.length) drOpen(state.files);
  }
}

/* ---------- Rail ---------- */

function renderRail() {
  el.toolList.replaceChildren(
    ...GROUPS.map((group) =>
      h(
        "div",
        { class: "rail-group" },
        h("span", { class: "rail-label" }, group.label),
        ...group.tools.map((id) => {
          const tool = tools.find((item) => item.id === id);
          return h(
            "button",
            { class: `tool-button${id === state.activeTool ? " active" : ""}`, type: "button", "aria-current": id === state.activeTool ? "page" : null, onclick: () => switchTool(id) },
            h("span", { "data-icon": tool.icon, html: icon(tool.icon) }),
            h("span", { class: "tool-name" }, tool.name),
            h("span", { class: "tool-code" }, tool.code)
          );
        })
      )
    )
  );
}

function renderExifStatus() {
  const { found, version, dir, checked } = state.exif;
  for (const node of [el.railExif, el.ticketExif]) {
    node.classList.toggle("ok", found);
    node.classList.toggle("bad", checked && !found);
    const text = !checked ? "Checking ExifTool…" : found ? `ExifTool ${version}${node === el.ticketExif ? ` · ${dir}` : ""}` : "ExifTool not found";
    node.querySelector("span").textContent = text;
  }
  $("#exifLooked").textContent = `Looked in ${(state.exif.looked || []).join(" · ") || "/opt/homebrew/bin · /usr/local/bin · /usr/bin"}`;
}

async function checkExifTool(refresh = false) {
  const status = await window.reprokit.exiftoolStatus({ refresh });
  state.exif = { ...status, checked: true };
  render();
  if (state.exif.found && state.activeTool === "washer") inspectWasherFiles();
  return status;
}

/* ---------- Stage ---------- */

function renderStage() {
  const tool = activeTool();
  const hasFiles = state.files.length > 0;
  const washerMissing = tool.id === "washer" && state.exif.checked && !state.exif.found;

  el.toolKicker.textContent = `${TOOL_NUMBER.get(tool.id)} · ${tool.kicker}`;
  el.toolTitle.textContent = tool.title;

  // Glossary and Builder: no bench, no results. The bench's files stay put for the other tools.
  el.sfView.hidden = !tool.view || tool.id === "markdown";
  el.mdView.hidden = tool.id !== "markdown";
  el.stage.classList.toggle("sf-mode", Boolean(tool.view));
  if (tool.view) {
    el.benchState.hidden = true;
    el.clearButton.hidden = true;
    for (const node of [el.dropZone, el.exifMissing, el.dropStrip, el.copyPanel, el.jobPanel, el.sheetPanel, el.washerView, el.editorView, el.resultsPanel]) node.hidden = true;
    el.stage.classList.remove("editing");
    viewHost(tool)?.renderStage(tool.id);
    return;
  }
  el.benchState.hidden = hasFiles;
  el.clearButton.hidden = !hasFiles;
  el.clearButton.disabled = state.busy;

  el.dropTitle.textContent = tool.drop;
  el.dropHint.textContent = tool.hint;
  el.dropChips.replaceChildren(...tool.chips.map((chip) => h("span", { class: "chip" }, chip)));
  el.addButton.disabled = state.busy;

  el.exifMissing.hidden = !washerMissing;
  el.dropZone.hidden = washerMissing || hasFiles;
  el.dropStrip.hidden = washerMissing || !hasFiles;

  const showJob = hasFiles && !["contact", "washer", "editor"].includes(tool.id);
  el.copyPanel.hidden = !(hasFiles && tool.id === "photocopy");
  el.jobPanel.hidden = !showJob;
  el.sheetPanel.hidden = !(hasFiles && tool.id === "contact");
  el.washerView.hidden = !(hasFiles && tool.id === "washer" && !washerMissing);

  el.editorView.hidden = !(hasFiles && tool.id === "editor");
  el.stage.classList.toggle("editing", hasFiles && tool.id === "editor");
  const showResults = tool.id === "washer" || tool.id === "editor" ? false : tool.id === "contact" ? !hasFiles || state.resultCards.length > 0 : true;
  el.resultsPanel.hidden = !showResults;
  el.resultsPanel.classList.toggle("grow", hasFiles && tool.id !== "contact" && tool.id !== "photocopy");

  renderDropStrip(tool);
  if (showJob) renderJobList(tool);
  if (tool.id === "contact" && hasFiles) renderContactPreview();
  if (tool.id === "photocopy" && hasFiles) scheduleCopyPreview();
  if (tool.id === "washer" && hasFiles && !washerMissing) renderWasher();
  if (tool.id === "editor" && hasFiles) renderEditor();
  renderResults();
}

function renderDropStrip(tool) {
  el.dropStrip.classList.toggle("links-right", tool.id === "contact");
  if (tool.id === "contact") {
    const dirs = [...new Set(state.files.map(dirname))];
    el.stripText.replaceChildren(`${plural(state.files.length, "frame")} from`, h("span", { class: "mono" }, dirs.length === 1 ? tildify(dirs[0]) : `${dirs.length} folders`));
    el.addMoreButton.textContent = "Add frames…";
  } else {
    const noun = tool.accept === "photos" ? "photos" : tool.accept === "images" || tool.accept === "washer" || tool.accept === "art" ? "images" : tool.accept === "svg" ? "SVGs" : tool.accept === "fonts" ? "fonts" : "files";
    el.stripText.textContent = `Drop more ${noun} here, or`;
    el.addMoreButton.textContent = "Choose files…";
  }
  el.stripMeta.textContent = tool.id === "washer" ? `${tool.chips.join(" ")} · nothing changes until you wash` : tool.chips.join(" ");
  el.addMoreButton.disabled = state.busy;
}

function infoLine(filePath) {
  const info = state.fileInfo.get(filePath) || {};
  return [shortDir(filePath), info.width && info.height ? `${info.width}×${info.height}` : "", extension(filePath).toUpperCase(), info.sizeLabel || ""].filter(Boolean).join(" · ");
}

function renderJobList(tool) {
  const totalBytes = state.files.reduce((sum, filePath) => sum + (state.fileInfo.get(filePath)?.size || 0), 0);
  const inherited = state.fileSourceTool && state.fileSourceTool !== tool.id ? ` · from ${tools.find((t) => t.id === state.fileSourceTool)?.name}` : "";
  el.fileCount.textContent = `${plural(state.files.length, "file")}${totalBytes ? ` · ${formatBytes(totalBytes)}` : ""}${inherited}`;
  el.fileList.replaceChildren(
    ...state.files.map((filePath) => {
      const status = state.fileStatuses.get(filePath) || {};
      const row = h("li", { class: `file-row${status.status ? ` is-${status.status}` : ""}` });
      const meta = status.status === "bad" && status.note ? status.note : infoLine(filePath);
      row.append(
        thumbNode(filePath, 96),
        h("span", { class: "file-body" }, h("span", { class: "file-name", title: filePath }, basename(filePath)), h("span", { class: "file-meta" }, meta)),
        status.stat ? h("span", { class: `file-stat ${status.statTone || ""}` }, status.stat) : h("span"),
        status.status === "ok" ? stamp("Done", "ok") : status.status === "bad" ? stamp("Failed", "bad") : status.status === "running" ? stamp("Running", "run") : status.status === "queued" ? stamp("Queued", "outline") : h("span"),
        iconButton("close", `Remove ${basename(filePath)}`, () => removeFile(filePath))
      );
      row.lastChild.disabled = state.busy;
      if (status.status === "running") row.append(h("span", { class: "row-progress" }, h("i")));
      return row;
    })
  );
}

/* ---------- Results ---------- */

function resultCard({ title, lines = [], tone = "", revealPath = "", code = "", extra = null, stampText = "", retry = null }) {
  const card = h("article", { class: `result-card ${tone}` });
  const label = stampText || (tone === "ok" ? "Done" : tone === "bad" ? "Failed" : "");
  card.append(h("div", { class: "card-head" }, h("strong", { title }, title), label ? stamp(label, tone === "bad" ? "bad" : tone === "ok" ? "ok" : "neutral") : null));
  lines.forEach((line) => {
    if (!line) return;
    const item = typeof line === "string" ? { text: line } : line;
    const node = h("span", { class: `line ${item.cls || ""}` });
    if (item.node) node.append(item.node);
    else node.textContent = item.text;
    card.append(node);
  });
  if (code) card.append(h("pre", {}, code));
  if (extra) card.append(extra);
  const actions = [];
  if (revealPath) actions.push(h("button", { class: "btn quiet small", type: "button", onclick: () => window.reprokit.revealPath(revealPath) }, "Reveal"));
  if (retry) actions.push(h("button", { class: "btn quiet small", type: "button", onclick: retry }, "Retry"));
  if (actions.length) card.append(h("div", { class: "card-actions" }, ...actions));
  return card;
}

function swatchResultCard({ hex, rgb, name }) {
  const card = h("article", { class: "result-card swatch-card", tabindex: "0", title: `Copy ${hex}` });
  card.append(h("div", { class: "swatch", style: `background:${hex}` }), h("div", { class: "card-head" }, h("strong", {}, hex), stamp("Copy", "outline")), h("span", { class: "line data" }, `${rgb} · ${name}`));
  const copy = async () => {
    await window.reprokit.copyText(hex);
    setStatusText(`${hex} copied.`);
    card.classList.add("copied");
    card.querySelector(".stamp").textContent = "Copied";
    setTimeout(() => {
      card.classList.remove("copied");
      card.querySelector(".stamp").textContent = "Copy";
    }, 900);
  };
  card.addEventListener("click", copy);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      copy();
    }
  });
  return card;
}

function pendingCard() {
  const waiting = state.files.filter((filePath) => ["queued", "running"].includes(state.fileStatuses.get(filePath)?.status));
  if (!state.busy || !waiting.length) return null;
  const card = h("article", { class: "result-card pending" });
  card.append(h("div", { class: "card-head" }, h("strong", {}, `${waiting.length} more on the press`)));
  waiting.slice(0, 5).forEach((filePath) => {
    const status = state.fileStatuses.get(filePath);
    card.append(h("span", { class: "line data" }, `${stem(filePath)} · ${status.status === "running" ? "running" : "queued"}`));
  });
  return card;
}

function renderResults() {
  const pending = pendingCard();
  el.results.replaceChildren(...state.resultCards, ...(pending ? [pending] : []));
  el.resultsEmpty.hidden = state.resultCards.length > 0 || Boolean(pending);
  el.statusText.textContent = state.statusText;
}

function runTally() {
  const statuses = state.files.map((filePath) => state.fileStatuses.get(filePath)?.status);
  const done = statuses.filter((s) => s === "ok").length;
  const failed = statuses.filter((s) => s === "bad").length;
  const toGo = statuses.filter((s) => s === "queued" || s === "running").length;
  return [done ? `${done} done` : "", failed ? `${failed} failed` : "", toGo ? `${toGo} to go` : ""].filter(Boolean).join(" · ");
}

/* ---------- Ticket ---------- */

function renderTicket() {
  const tool = activeTool();
  document.querySelectorAll(".settings").forEach((section) => section.classList.toggle("active", section.dataset.settings === tool.id));

  // Save to
  if (tool.id === "washer") {
    el.outputPath.textContent = state.washerOutputDir ? tildify(state.washerOutputDir) : "Beside each original";
    el.resetOutputButton.hidden = !state.washerOutputDir;
  } else {
    el.outputPath.textContent = tildify(state.outputDir) || "Loading…";
    el.resetOutputButton.hidden = true;
  }
  el.openOutputButton.disabled = tool.id === "washer" && !state.washerOutputDir;
  $("#saveToField").hidden = tool.id === "editor" || Boolean(tool.view);
  if (tool.id === "editor") renderEditorTicket();

  const isDdnc = $("#imagePreset").value === "ddnc-shop";
  $("#ddncOrientationField").hidden = !isDdnc;
  $("#ddncNote").hidden = !isDdnc;
  $("#suffixEcho").textContent = $("#washerSuffix").value.trim() || "-washed";

  renderTicketFoot(tool);
}

function toolReadyLine(tool) {
  const n = state.files.length;
  if (tool.id === "images") {
    const options = imageOptions();
    return [`${plural(n, "image")} → ${options.format.toUpperCase()}${["webp", "avif", "jpeg"].includes(options.format) && !options.lossless ? ` q${options.quality}` : ""}`, totalSizeLabel()];
  }
  if (tool.id === "contact") return [`${plural(n, "frame")} → 1 sheet · ${$("#sheetFormat").value.toUpperCase()}`, totalSizeLabel()];
  if (tool.id === "washer") {
    const inspections = [...state.washer.inspections.values()].filter((item) => item.ok);
    const tags = inspections.reduce((sum, item) => sum + item.total, 0);
    const flagged = inspections.reduce((sum, item) => sum + item.flagged, 0);
    return [`${plural(n, "file")} · ${tags} tags to remove`, flagged ? { text: `${flagged} flagged`, cls: "flag" } : "—"];
  }
  return [`${plural(n, tool.noun)} on the bench`, totalSizeLabel()];
}

function totalSizeLabel() {
  const bytes = state.files.reduce((sum, filePath) => sum + (state.fileInfo.get(filePath)?.size || 0), 0);
  return bytes ? formatBytes(bytes) : "—";
}

function setRunLine(left, right, mode) {
  el.runLine.parentElement.className = `run-line ${mode || ""}`;
  el.runLine.textContent = left;
  if (right && typeof right === "object") {
    el.runLineRight.textContent = right.text;
    el.runLineRight.className = right.cls;
  } else {
    el.runLineRight.textContent = right || "";
    el.runLineRight.className = "";
  }
}

function runButtonLabel(tool) {
  if (tool.id === "washer") return state.files.length ? `Wash ${plural(state.files.length, "file")}` : "Wash files";
  if (tool.id === "metadata") return $("#metadataWrite").checked ? "Write metadata" : "Inspect images";
  return tool.action;
}

function renderTicketFoot(tool) {
  const n = state.files.length;
  if (tool.view) {
    const foot = viewHost(tool)?.foot(tool.id) || { label: tool.action, disabled: true, left: "Loading…", right: "", hint: "" };
    el.stopButton.hidden = true;
    el.runProgress.hidden = true;
    el.runButton.hidden = Boolean(foot.hidden);
    el.runButton.disabled = Boolean(foot.disabled);
    el.runButton.textContent = foot.label;
    el.runButton.dataset.mode = "run";
    setRunLine(foot.left, foot.right, foot.mode || "");
    el.ticketHint.textContent = foot.hint || "";
    return;
  }
  if (tool.id === "editor") {
    const foot = drFootState();
    el.stopButton.hidden = true;
    el.runButton.hidden = false;
    el.runProgress.hidden = true;
    el.runButton.disabled = foot.disabled;
    el.runButton.textContent = foot.label;
    el.runButton.dataset.mode = "run";
    setRunLine(foot.left, foot.right, drRunning().length ? "running" : n ? "ready" : "");
    el.ticketHint.textContent = "⌘↵ fix · versions are kept until you quit";
    return;
  }
  const washerMissing = tool.id === "washer" && state.exif.checked && !state.exif.found;
  el.stopButton.hidden = true;
  el.runButton.hidden = false;
  el.runProgress.hidden = true;

  if (state.busy && state.run) {
    const { done, total, started } = state.run;
    const elapsed = Date.now() - started;
    const eta = done > 0 ? ((elapsed / done) * (total - done)) : 0;
    setRunLine(`${tool.id === "washer" ? "Washing" : "Running"} · ${Math.min(done + 1, total)} of ${total}`, done > 0 ? `${formatClock(eta)} left` : "—", "running");
    el.runProgress.hidden = false;
    el.runProgressBar.style.width = `${(done / Math.max(1, total)) * 100}%`;
    if (tool.perFile) {
      el.runButton.hidden = true;
      el.stopButton.hidden = false;
      el.stopButton.disabled = state.stopRequested;
      el.stopButton.textContent = state.stopRequested ? "Stopping after this file…" : "Stop after this file";
    } else {
      el.runButton.disabled = true;
      el.runButton.textContent = "Working…";
    }
    el.ticketHint.textContent = runHint(tool);
    return;
  }

  el.runButton.disabled = n === 0 || washerMissing;
  el.runButton.textContent = runButtonLabel(tool);
  el.runButton.dataset.mode = "run";

  if (state.lastRun) {
    const { ok, failed, total, ms } = state.lastRun;
    const verb = tool.id === "washer" ? "Washed" : "Done";
    setRunLine(`${verb} · ${ok} of ${total}${failed ? ` · ${failed} failed` : ""}${state.lastRun.stopped ? " · stopped" : ""}`, formatSeconds(ms), "done");
    if (tool.id === "washer" && ok > 0) {
      el.runButton.textContent = `Reveal ${plural(ok, "washed file")}`;
      el.runButton.dataset.mode = "reveal";
      el.runButton.disabled = false;
      const dirs = [...new Set(state.files.map(dirname))];
      el.ticketHint.textContent = `Originals untouched in ${dirs.length === 1 ? tildify(dirs[0]) : `${dirs.length} folders`}`;
      return;
    }
  } else if (washerMissing) {
    setRunLine("No files on the bench", "—", "");
  } else if (n === 0) {
    setRunLine("No files on the bench", "—", "");
  } else {
    const [left, right] = toolReadyLine(tool);
    setRunLine(left, right, "ready");
  }

  el.ticketHint.textContent = washerMissing ? "Install ExifTool to enable washing" : `⌘↵ ${tool.id === "washer" ? "wash" : "run"} · ⌘⌫ clear bench`;
}

function runHint(tool) {
  if (tool.id === "images") {
    const [left] = toolReadyLine(tool);
    return left;
  }
  return `${plural(state.run.total, tool.noun)} · ${tool.name}`;
}

/* ---------- Render ---------- */

function render() {
  renderRail();
  renderExifStatus();
  renderStage();
  renderTicket();
}

/* ---------- Settings readers ---------- */

function imageOptions() {
  return {
    preset: $("#imagePreset").value,
    orientation: $("#ddncOrientation").value || "portrait",
    format: $("#imageFormat").value,
    quality: Number($("#imageQuality").value),
    effort: Number($("#imageEffort").value),
    lossless: $("#lossless").checked,
    longestEdge: Number($("#longestEdge").value),
    keepMetadata: $("#keepMetadata").checked,
    noUpscale: $("#noUpscale").checked
  };
}

function renameOptions() {
  return {
    prefix: $("#renamePrefix").value,
    suffix: $("#renameSuffix").value,
    start: Number($("#renameStart").value),
    padding: Number($("#renamePadding").value),
    find: $("#renameFind").value,
    replace: $("#renameReplace").value,
    caseMode: $("#caseMode").value,
    sequence: $("#sequence").checked,
    spacesToHyphens: $("#spacesToHyphens").checked,
    underscoresToHyphens: true,
    removeBrackets: true,
    figmaPreset: $("#figmaPreset").checked
  };
}

function contactOptions() {
  return {
    columns: Number($("#sheetColumns").value),
    thumbWidth: Number($("#sheetWidth").value),
    format: $("#sheetFormat").value,
    resolution: $("#sheetResolution").value,
    background: $("#sheetBackground").value,
    stock: $("#sheetStock").value,
    frameSize: $("#sheetFrameSize").value,
    labels: $("#sheetLabels").checked,
    frame: $("#sheetFrame").checked
  };
}

function typeOptions() {
  return {
    previewText: $("#fontPreviewText").value || "The quick brown fox jumps over 0123456789",
    convert: $("#convertFonts").checked,
    format: $("#fontConvertFormat").value
  };
}

function metadataFields() {
  const film = $("#metaFilmCustom").value.trim() || $("#metaFilm").value;
  return {
    camera: $("#metaCamera").value,
    lens: $("#metaLens").value.trim(),
    aperture: $("#metaAperture").value,
    exposure: $("#metaExposure").value,
    film: film === "Custom..." ? "" : film,
    iso: $("#metaIso").value,
    notes: $("#metaNotes").value.trim()
  };
}

function washerOptions() {
  return {
    suffix: $("#washerSuffix").value.trim(),
    outputDir: state.washerOutputDir,
    keep: { icc: $("#keepIcc").checked, orientation: $("#keepOrientation").checked, copyright: $("#keepCopyright").checked }
  };
}

/* ---------- Rename preview ---------- */

function sanitizePreviewSegment(value) {
  return String(value || "").trim().replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").slice(0, 90);
}

function cleanPreviewName(name, options) {
  let value = name;
  if (options.figmaPreset) {
    value = value.replace(/@\d+x/gi, "").replace(/\s*copy\s*\d*/gi, "").replace(/frame\s*\d*/gi, "").replace(/group\s*\d*/gi, "").replace(/\s*-\s*/g, "-");
  }
  if (options.find) value = value.replaceAll(options.find, options.replace || "");
  if (options.removeBrackets) value = value.replace(/\[[^\]]*\]|\([^)]*\)/g, "");
  if (options.spacesToHyphens) value = value.replace(/\s+/g, "-");
  if (options.underscoresToHyphens) value = value.replace(/_+/g, "-");
  value = value.replace(/[^a-zA-Z0-9 ._-]/g, "").replace(/[-_ ]{2,}/g, "-").replace(/^-+|-+$/g, "");
  if (options.caseMode === "lower") value = value.toLowerCase();
  if (options.caseMode === "upper") value = value.toUpperCase();
  if (options.caseMode === "title") value = value.toLowerCase().replace(/(^|[-_ ])([a-z])/g, (_m, sep, letter) => `${sep}${letter.toUpperCase()}`);
  return sanitizePreviewSegment(value) || "asset";
}

function previewRenameTarget(filePath, options) {
  const name = basename(filePath);
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : "";
  const seq = String(Number(options.start) || 1).padStart(Number(options.padding) || 2, "0");
  const prefix = options.prefix ? `${sanitizePreviewSegment(options.prefix)}-` : "";
  const suffix = options.suffix ? `-${sanitizePreviewSegment(options.suffix)}` : "";
  const sequence = options.sequence ? `-${seq}` : "";
  return `${prefix}${cleanPreviewName(base, options)}${suffix}${sequence}${ext}`;
}

function updateRenamePreview() {
  const sample = state.files[0] || "/Design exports/Frame 12 @2x copy 3.png";
  $("#renamePreview p").textContent = `${basename(sample)} → ${previewRenameTarget(sample, renameOptions())}`;
}

/* ---------- Contact sheet preview ---------- */

const framePreviewCache = new Map();
let contactPreviewSerial = 0;

function framePreview(options) {
  const key = `${options.frame}-${options.stock}-${options.frameSize}`;
  if (!framePreviewCache.has(key)) framePreviewCache.set(key, window.reprokit.contactFramePreview({ options }));
  return framePreviewCache.get(key);
}

async function loadContactCaptions() {
  const missing = state.files.filter((filePath) => !state.inspectCache.has(filePath));
  if (!missing.length) return;
  const items = await window.reprokit.inspectImages({ files: missing });
  items.forEach((item) => state.inspectCache.set(item.path, item));
  if (state.activeTool === "contact") renderContactPreview();
}

function exifCaption(filePath) {
  const item = state.inspectCache.get(filePath);
  if (!item || item.error) return "";
  return [item.camera, item.aperture, item.exposure, item.iso].filter(Boolean).join(" · ").toUpperCase();
}

async function renderContactPreview() {
  const serial = (contactPreviewSerial += 1);
  const options = contactOptions();
  const columns = Math.max(1, Math.min(8, options.columns || 4));
  const rows = Math.ceil(state.files.length / columns);
  el.sheetMeta.textContent = `1 sheet · ${columns} × ${rows} · ${options.format.toUpperCase()} · ${options.resolution}`;
  el.sheetCaption.textContent = `Sheet 1 / 1 · ${plural(state.files.length, "frame")} · tiles ${options.thumbWidth * (options.resolution === "print" ? 2 : 1)} px wide`;

  const frame = options.frame && options.stock !== "DIGITAL" ? await framePreview(options) : null;
  if (serial !== contactPreviewSerial) return;
  const ratio = frame?.ratio || (options.frameSize === "120mm" ? 1 : 2 / 3);
  const insets = frame?.insets || { left: 0, top: 0, right: 0, bottom: 0 };

  el.sheetPreview.className = `sheet-paper ${options.background === "light" ? "light" : ""}`;
  el.sheetPreview.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  el.sheetPreview.replaceChildren(
    ...state.files.map((filePath, index) => {
      const frameNode = h("div", { class: `sheet-frame${frame?.dataUri ? "" : " plain"}`, style: `aspect-ratio: 1 / ${ratio}` });
      const photo = h("img", { class: "photo", alt: "", draggable: "false" });
      if (frame?.dataUri) {
        photo.style.left = `${insets.left * 100}%`;
        photo.style.top = `${insets.top * 100}%`;
        photo.style.width = `${(1 - insets.left - insets.right) * 100}%`;
        photo.style.height = `${(1 - insets.top - insets.bottom) * 100}%`;
      }
      const key = `${filePath}@480`;
      if (state.thumbs.get(key)) photo.src = state.thumbs.get(key);
      else {
        window.reprokit.thumbnail({ file: filePath, size: 480 }).then((uri) => {
          state.thumbs.set(key, uri || "");
          if (uri) photo.src = uri;
        });
      }
      frameNode.append(photo);
      if (frame?.dataUri) frameNode.append(h("img", { class: "skin", src: frame.dataUri, alt: "", draggable: "false" }));
      const tile = h("div", { class: "sheet-tile" }, frameNode);
      const remove = iconButton("close", `Remove ${basename(filePath)}`, () => removeFile(filePath));
      remove.classList.add("remove");
      tile.append(remove);
      if (options.labels) {
        tile.append(h("div", { class: "sheet-label" }, h("b", {}, `${String(index + 1).padStart(2, "0")}  ${stem(filePath)}`), h("span", {}, exifCaption(filePath) || "NO EXIF")));
      }
      return tile;
    })
  );
}

/* ---------- Washer ---------- */

async function inspectWasherFiles() {
  if (state.activeTool !== "washer" || !state.exif.found || state.washer.inspecting) return;
  const pending = state.files.filter((filePath) => !state.washer.inspections.has(filePath));
  if (!pending.length) return;
  state.washer.inspecting = true;
  if (!state.washer.selected || !state.files.includes(state.washer.selected)) state.washer.selected = state.files[0];
  render();
  try {
    for (const filePath of pending) {
      const [result] = await window.reprokit.washerInspect({ files: [filePath] });
      state.washer.inspections.set(filePath, result);
      if (state.activeTool === "washer") render();
    }
  } finally {
    state.washer.inspecting = false;
  }
  if (state.files.some((filePath) => !state.washer.inspections.has(filePath))) inspectWasherFiles();
  else render();
}

function washerAllWashed() {
  return state.files.length > 0 && state.files.every((filePath) => state.washer.washes.get(filePath)?.ok);
}

function tallyCell(value, label, tone = "") {
  return h("div", { class: `tally-cell ${tone}` }, h("b", {}, String(value)), h("span", {}, label));
}

function renderWasher() {
  const { inspections, washes } = state.washer;
  if (!state.washer.selected || !state.files.includes(state.washer.selected)) state.washer.selected = state.files[0];
  const okInspections = state.files.map((filePath) => inspections.get(filePath)).filter((item) => item?.ok);
  const washed = state.files.map((filePath) => washes.get(filePath)).filter((item) => item?.ok);

  if (washed.length && washerAllWashed()) {
    const removed = washed.reduce((sum, item) => sum + item.before.total - item.after.total, 0);
    const kept = washed.reduce((sum, item) => sum + item.after.total, 0);
    const left = washed.reduce((sum, item) => sum + item.after.flagged, 0);
    const keep = washed[0].keep;
    const keptLabel = ["Kept", [keep.icc ? "ICC" : "", keep.orientation ? "orientation" : "", keep.copyright ? "credit" : ""].filter(Boolean).join(" + ") || "nothing"].join(" · ");
    el.washerTally.replaceChildren(
      tallyCell(washed.length, `${washed.length === 1 ? "File" : "Files"} washed`, "ok"),
      tallyCell(removed, "Tags removed"),
      tallyCell(kept, keptLabel),
      tallyCell(left, "Code-like left", left ? "bad" : "")
    );
  } else {
    const tags = okInspections.reduce((sum, item) => sum + item.total, 0);
    const gps = okInspections.filter((item) => item.location > 0).length;
    const flagged = okInspections.reduce((sum, item) => sum + item.flagged, 0);
    el.washerTally.replaceChildren(
      tallyCell(state.files.length, "Files on the bench"),
      tallyCell(state.washer.inspecting && !okInspections.length ? "…" : tags, "Tags found"),
      tallyCell(gps, `${gps === 1 ? "File carries" : "Files carry"} GPS`, gps ? "gold" : ""),
      tallyCell(flagged, "Code-like values", flagged ? "bad" : "")
    );
  }

  const totalBytes = state.files.reduce((sum, filePath) => sum + (state.fileInfo.get(filePath)?.size || 0), 0);
  el.washerFilesMeta.textContent = washed.length ? `${washed.length} washed` : `${state.files.length}${totalBytes ? ` · ${formatBytes(totalBytes)}` : ""}`;
  el.washerFilesFoot.textContent = washed.length
    ? "Each washed copy sits next to its original. Nothing was decoded or recompressed."
    : "Code-like = script tags, shell calls, eval(), base64 blobs or prompt-injection phrasing hidden in a text field.";

  el.washerFileList.replaceChildren(
    ...state.files.map((filePath) => {
      const inspection = inspections.get(filePath);
      const wash = washes.get(filePath);
      const status = state.fileStatuses.get(filePath)?.status;
      let sub;
      let badge = null;
      if (wash?.ok) {
        sub = `${wash.before.total} → ${wash.after.total} tags`;
        badge = stamp("Washed", "ok");
      } else if (wash && !wash.ok) {
        sub = "wash failed";
        badge = stamp("Failed", "bad");
      } else if (status === "running") {
        sub = `${inspection?.total ?? "…"} tags`;
        badge = stamp("Washing", "run");
      } else if (!inspection) {
        sub = "reading…";
        badge = stamp("Reading", "outline");
      } else if (!inspection.ok) {
        sub = "could not read";
        badge = stamp("Failed", "bad");
      } else {
        sub = plural(inspection.total, "tag");
        if (inspection.flagged) badge = stamp(`${inspection.flagged} code`, "flag");
        else if (inspection.location) badge = stamp("GPS", "gold");
      }
      const row = h(
        "li",
        { class: `washer-file${filePath === state.washer.selected ? " active" : ""}`, role: "button", tabindex: "0" },
        thumbNode(filePath, 96, "thumb small"),
        h("span", { class: "file-body" }, h("span", { class: "file-name", title: filePath }, basename(filePath)), h("span", { class: "file-sub" }, sub, badge)),
        iconButton("close", `Remove ${basename(filePath)}`, (event) => {
          event.stopPropagation();
          removeFile(filePath);
        })
      );
      row.addEventListener("click", () => {
        state.washer.selected = filePath;
        renderWasher();
      });
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          state.washer.selected = filePath;
          renderWasher();
        }
      });
      return row;
    })
  );

  const selected = state.washer.selected;
  const wash = washes.get(selected);
  if (wash?.ok) renderBeforeAfter(selected, wash);
  else renderFindings(selected, inspections.get(selected), wash);
}

function sectionsFor(findings) {
  const flagged = findings.filter((item) => item.flagged);
  const location = findings.filter((item) => !item.flagged && item.location);
  const camera = findings.filter((item) => !item.flagged && !item.location && item.camera);
  const other = findings.filter((item) => !item.flagged && !item.location && !item.camera);
  return { flagged, location, camera, other };
}

function renderFindings(filePath, inspection, wash) {
  const name = basename(filePath).toUpperCase();
  const head = h("header", { class: "panel-head" }, h("h2", {}, `Findings · ${name}`));
  if (!inspection) {
    el.washerDetail.replaceChildren(head, h("p", { class: "table-empty" }, "Reading hidden metadata…"));
    return;
  }
  if (!inspection.ok) {
    el.washerDetail.replaceChildren(head, h("p", { class: "table-empty" }, inspection.error));
    return;
  }
  const groups = Object.keys(inspection.groups).length;
  head.append(h("span", { class: "panel-meta" }, `${plural(inspection.total, "tag")} · ${plural(groups, "group")}`));

  const sections = sectionsFor(inspection.findings);
  const filter = state.washer.filter;
  const tabs = [
    ["all", `All ${inspection.total}`],
    ["flagged", `Flagged ${sections.flagged.length}`],
    ["location", `Location ${sections.location.length}`],
    ["camera", `Camera ${sections.camera.length}`]
  ];
  const tabRow = h(
    "div",
    { class: "segment-tabs", role: "tablist" },
    ...tabs.map(([key, label]) =>
      h("button", { type: "button", role: "tab", class: filter === key ? "active" : "", "aria-selected": String(filter === key), onclick: () => { state.washer.filter = key; renderWasher(); } }, label)
    )
  );
  const copyButton = h("button", { class: "link", type: "button", onclick: () => copyReport(filePath, inspection) }, "Copy report");
  const filterRow = h("div", { class: "filter-row" }, tabRow, copyButton);

  const table = h("div", { class: "data-table" }, h("div", { class: "table-head" }, h("span", {}, "Group"), h("span", {}, "Tag"), h("span", {}, "Value")));
  const addSection = (title, items, badge) => {
    if (!items.length) return;
    table.append(h("div", { class: "section-row" }, title, h("small", {}, plural(items.length, title === "Flagged" ? "value" : "tag")), badge));
    items.forEach((item) => {
      const groupCell = h("span", { class: "group" }, item.group);
      if (item.flagged) groupCell.append(stamp("Code-like", "flag"));
      table.append(h("div", { class: `table-row${item.flagged ? " flagged" : ""}` }, groupCell, h("span", { class: "tag" }, item.tag), h("span", { class: "value", title: item.value }, item.value)));
    });
  };
  if (filter === "all" || filter === "flagged") addSection("Flagged", sections.flagged, stamp("Review before sharing", "flag"));
  if (filter === "all" || filter === "location") addSection("Location", sections.location, stamp("Location", "gold"));
  if (filter === "all" || filter === "camera") addSection("Camera", sections.camera, null);
  if (filter === "all") addSection("Everything else", sections.other, null);
  if (table.children.length === 1) table.append(h("p", { class: "table-empty" }, filter === "all" ? "No readable metadata found. The file may already be clean." : "Nothing in this filter."));

  const nodes = [head, filterRow, table];
  if (wash && !wash.ok) nodes.push(h("div", { class: "output-card bad" }, thumbNode(filePath, 96), h("span", { class: "file-body" }, h("span", { class: "file-name" }, "Wash failed"), h("span", { class: "file-meta" }, wash.error)), h("span")));
  el.washerDetail.replaceChildren(...nodes);
}

function copyReport(filePath, inspection) {
  const sections = sectionsFor(inspection.findings);
  const block = (title, items) => (items.length ? [`\n[${title}]`, ...items.map((item) => `${item.group}  ${item.tag}: ${item.value}`)] : []);
  const text = [
    `Washer report — ${basename(filePath)}`,
    `${filePath}`,
    `${plural(inspection.total, "tag")} · ${sections.flagged.length} code-like · ${sections.location.length} location`,
    ...block("Flagged", sections.flagged),
    ...block("Location", sections.location),
    ...block("Camera", sections.camera),
    ...block("Everything else", sections.other)
  ].join("\n");
  window.reprokit.copyText(text);
  setStatusText("Report copied.");
  const link = el.washerDetail.querySelector(".filter-row .link");
  if (link) {
    link.textContent = "Copied";
    setTimeout(() => (link.textContent = "Copy report"), 1200);
  }
}

function renderBeforeAfter(filePath, wash) {
  const head = h("header", { class: "panel-head" }, h("h2", {}, `Before / after · ${stem(filePath).toUpperCase()}`), h("span", { class: "panel-meta" }, `${wash.before.total} → ${plural(wash.after.total, "tag")}`));
  const table = h("div", { class: "data-table" }, h("div", { class: "ba-row head" }, h("span", {}, "Group"), h("span", {}, "Before"), h("span", {}, "After"), h("span", {}, "Removed")));
  const groups = Object.entries(wash.before.groups).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const max = Math.max(1, ...groups.map(([, count]) => count));
  groups.forEach(([group, before]) => {
    const after = wash.after.groups[group] || 0;
    const removed = before - after;
    const keptTags = wash.after.kept.filter((item) => item.group === group);
    const note = h("span", { class: "removed" }, h("span", { class: "bar" }, h("i", { style: `width:${(removed / max) * 100}%` })));
    const flagged = wash.before.flaggedGroups?.[group];
    if (keptTags.length) {
      note.append(stamp("Kept", "neutral"), h("span", { class: "note-text" }, keptTags.map((item) => (item.group === "ICC_Profile" ? item.value : item.tag.toLowerCase())).join(", ")));
    } else if (flagged) {
      note.append(h("span", { class: "note-text bad" }, `${flagged} code-like`));
    } else if (group === "GPS") {
      note.append(h("span", { class: "note-text gold" }, "location"));
    }
    table.append(h("div", { class: "ba-row" }, h("span", { class: "grp" }, group), h("span", { class: "num" }, before), h("span", { class: `num after${after ? " left" : ""}` }, after), note));
  });
  const removedTotal = wash.before.total - wash.after.total;
  table.append(
    h("div", { class: "ba-row total" }, h("span", { class: "grp" }, "TOTAL"), h("span", { class: "num" }, wash.before.total), h("span", { class: "num after" }, wash.after.total), h("span", { class: "removed" }, `${removedTotal} removed · ${wash.after.total} kept by your ticket`))
  );
  const card = h(
    "div",
    { class: "output-card" },
    thumbNode(wash.outputPath, 96),
    h("span", { class: "file-body" }, h("span", { class: "file-name", title: wash.outputPath }, basename(wash.outputPath)), h("span", { class: "file-meta" }, `${shortDir(wash.outputPath)} · ${formatBytes(wash.beforeSize)} → ${formatBytes(wash.afterSize)} · not re-encoded`)),
    h("button", { class: "btn quiet small", type: "button", onclick: () => window.reprokit.revealPath(wash.outputPath), html: `${icon("reveal")}<span>Reveal</span>` })
  );
  el.washerDetail.replaceChildren(head, table, card);
}

/* ---------- Runners ---------- */

function markAll(status) {
  state.files.forEach((filePath) => state.fileStatuses.set(filePath, { status }));
}

function setFileStatusesFrom(results, fallback = []) {
  results.forEach((item) => {
    const key = item.inputPath || item.path || item.filePath;
    if (key) state.fileStatuses.set(key, { status: item.ok === false || item.error ? "bad" : "ok", note: item.error || "" });
  });
  fallback.forEach((filePath) => {
    if (state.fileStatuses.get(filePath)?.status === "running" || !state.fileStatuses.has(filePath)) state.fileStatuses.set(filePath, { status: "ok" });
  });
}

function imageResultCards(filePath, response, options, ms) {
  const items = response.results || [];
  if (!items.length) return [resultCard({ title: basename(filePath), tone: "bad", lines: [{ text: "Nothing was exported.", cls: "error" }] })];
  return items.map((item) => {
    if (!item.ok) {
      return resultCard({
        title: basename(item.inputPath),
        tone: "bad",
        lines: [{ text: item.error || "Could not decode image.", cls: "error" }, { text: "Check the file opens in Preview, then retry.", cls: "data" }],
        retry: () => retryImage(item.inputPath)
      });
    }
    const pct = item.before ? Math.round((1 - item.after / item.before) * 100) : 0;
    const change = h("span", {}, `${formatBytes(item.before)} → ${formatBytes(item.after)}   `, h("span", { class: pct > 0 ? "good" : "" }, percentChange(item.before, item.after)));
    const quality = ["webp", "avif", "jpeg"].includes(options.format) && !options.lossless ? ` q${options.quality}` : options.lossless ? " lossless" : "";
    return resultCard({
      title: basename(item.outputPath),
      tone: "ok",
      lines: [{ node: change, cls: "strong" }, { text: [item.variant, (item.dimensions || "").replace(/\s*x\s*/, "×"), `${options.format.toUpperCase()}${quality}`, formatSeconds(ms)].filter(Boolean).join(" · "), cls: "data" }],
      revealPath: item.outputPath
    });
  });
}

async function processOneImage(filePath, options) {
  state.fileStatuses.set(filePath, { status: "running" });
  render();
  const started = Date.now();
  let response;
  try {
    response = await window.reprokit.processImages({ files: [filePath], outputDir: state.outputDir, options });
    state.outputDir = response.outputDir || state.outputDir;
  } catch (error) {
    response = { results: [{ inputPath: filePath, ok: false, error: error.message }] };
  }
  const items = response.results || [];
  const ok = items.length > 0 && items.every((item) => item.ok);
  const before = items[0]?.before || 0;
  const after = items.filter((item) => item.ok).reduce((sum, item) => sum + (item.after || 0), 0);
  const pct = before && ok ? Math.round((1 - after / before) * 100) : null;
  state.fileStatuses.set(filePath, {
    status: ok ? "ok" : "bad",
    note: ok ? "" : items.find((item) => !item.ok)?.error || "Export failed",
    stat: pct === null ? "" : percentChange(before, after),
    statTone: pct !== null && pct > 0 ? "good" : ""
  });
  return { ok, cards: imageResultCards(filePath, response, options, Date.now() - started) };
}

async function runImages() {
  const options = imageOptions();
  const queue = [...state.files];
  queue.forEach((filePath) => state.fileStatuses.set(filePath, { status: "queued" }));
  let ok = 0;
  for (const filePath of queue) {
    if (state.stopRequested) break;
    const result = await processOneImage(filePath, options);
    if (result.ok) ok += 1;
    state.resultCards.push(...result.cards);
    state.run.done += 1;
    setStatusText(runTally());
    render();
  }
  queue.forEach((filePath) => {
    if (state.fileStatuses.get(filePath)?.status === "queued") state.fileStatuses.delete(filePath);
  });
  return { ok, failed: state.run.done - ok };
}

async function retryImage(filePath) {
  if (state.busy) return;
  state.busy = true;
  state.run = { done: 0, total: 1, started: Date.now() };
  state.resultCards = state.resultCards.filter((card) => !card.querySelector(`strong[title="${CSS.escape(basename(filePath))}"]`) || !card.classList.contains("bad"));
  try {
    const result = await processOneImage(filePath, imageOptions());
    state.resultCards.push(...result.cards);
  } finally {
    state.busy = false;
    state.run = null;
    setStatusText(runTally());
    render();
  }
}

async function runWasher() {
  const options = washerOptions();
  const queue = [...state.files];
  queue.forEach((filePath) => {
    state.washer.washes.delete(filePath);
    state.fileStatuses.set(filePath, { status: "queued" });
  });
  let ok = 0;
  for (const filePath of queue) {
    if (state.stopRequested) break;
    state.fileStatuses.set(filePath, { status: "running" });
    state.washer.selected = filePath;
    render();
    const result = await window.reprokit.washerWash({ file: filePath, options });
    state.washer.washes.set(filePath, result);
    state.fileStatuses.set(filePath, { status: result.ok ? "ok" : "bad", note: result.error || "" });
    if (result.ok) ok += 1;
    state.run.done += 1;
    render();
  }
  queue.forEach((filePath) => {
    if (state.fileStatuses.get(filePath)?.status === "queued") state.fileStatuses.delete(filePath);
  });
  const firstOk = queue.find((filePath) => state.washer.washes.get(filePath)?.ok);
  if (firstOk) state.washer.selected = firstOk;
  return { ok, failed: state.run.done - ok };
}

async function runRename() {
  const preview = await window.reprokit.previewRename({ files: state.files, options: renameOptions() });
  const apply = confirm(`Rename ${plural(preview.length, "file")} in place?`);
  if (!apply) {
    state.resultCards = preview.map((item) => resultCard({ title: item.from, stampText: "Preview", lines: [{ text: `→ ${item.to}`, cls: "strong" }] }));
    setStatusText("Rename preview ready.");
    state.fileStatuses.clear();
    return { ok: 0, failed: 0, preview: true };
  }
  const results = await window.reprokit.applyRename({ files: state.files, options: renameOptions() });
  const renamed = new Map(results.filter((item) => item.ok).map((item) => [item.inputPath, item.outputPath]));
  state.files = state.files.map((filePath) => renamed.get(filePath) || filePath);
  state.fileStatuses.clear();
  results.forEach((item) => state.fileStatuses.set(item.ok ? item.outputPath : item.inputPath, { status: item.ok ? "ok" : "bad", note: item.error || "" }));
  state.fileInfo.clear();
  refreshFileInfo();
  state.resultCards = results.map((item) =>
    resultCard({ title: item.from, tone: item.ok ? "ok" : "bad", lines: [item.ok ? { text: `→ ${item.to}`, cls: "strong" } : { text: item.error, cls: "error" }], revealPath: item.ok ? item.outputPath : "" })
  );
  const ok = results.filter((item) => item.ok).length;
  setStatusText(`${plural(ok, "file")} renamed`);
  return { ok, failed: results.length - ok };
}

async function runPalette() {
  const response = await window.reprokit.extractPalette({ files: state.files, count: Number($("#paletteCount").value) });
  if (response.error) {
    state.resultCards = [resultCard({ title: "Palette", tone: "bad", lines: [{ text: response.error, cls: "error" }] })];
    setStatusText(response.error);
    markAll("bad");
    return { ok: 0, failed: 1 };
  }
  const css = response.colors.map((color) => `  --${color.name}: ${color.hex};`).join("\n");
  state.resultCards = [...response.colors.map((color) => swatchResultCard(color)), resultCard({ title: "CSS variables", stampText: "Copy", code: `:root {\n${css}\n}` })];
  const cssCard = state.resultCards[state.resultCards.length - 1];
  cssCard.style.cursor = "copy";
  cssCard.addEventListener("click", () => {
    window.reprokit.copyText(`:root {\n${css}\n}`);
    setStatusText("CSS variables copied.");
  });
  state.fileStatuses.clear();
  if (response.filePath) state.fileStatuses.set(response.filePath, { status: "ok" });
  setStatusText(`${plural(response.colors.length, "colour")} from ${basename(response.filePath)}`);
  return { ok: 1, failed: 0 };
}

async function runType() {
  const options = typeOptions();
  const fonts = await window.reprokit.inspectFonts({ files: state.files });
  const cards = fonts.map((font, index) => {
    let preview = null;
    if (!font.error && font.path) {
      const faceName = `reprokit-preview-${index}-${Date.now()}`;
      document.head.append(h("style", {}, `@font-face { font-family: "${faceName}"; src: url("${fileUrl(font.path)}"); }`));
      preview = h("div", { class: "font-preview", style: `font-family:"${faceName}"` }, options.previewText);
    }
    return resultCard({
      title: font.fullName || font.name,
      tone: font.error ? "bad" : "ok",
      stampText: font.error ? "Failed" : (font.format || "").toUpperCase(),
      lines: font.error ? [{ text: font.error, cls: "error" }] : [{ text: [font.family, `${font.style} ${font.weight || ""}`.trim()].filter(Boolean).join(" · "), cls: "strong" }, { text: font.sizeLabel, cls: "data" }],
      code: font.css || "",
      extra: preview
    });
  });
  if (options.convert) {
    const response = await window.reprokit.convertFonts({ files: state.files, outputDir: state.outputDir, options: { format: options.format } });
    state.outputDir = response.outputDir;
    cards.push(
      ...response.results.map((item) =>
        resultCard({
          title: item.ok ? basename(item.outputPath) : basename(item.inputPath),
          tone: item.ok ? "ok" : "bad",
          lines: [item.ok ? { text: `Converted to ${options.format.toUpperCase()} · ${item.sizeLabel}`, cls: "strong" } : { text: item.error, cls: "error" }],
          revealPath: item.ok ? item.outputPath : ""
        })
      )
    );
  }
  state.resultCards = cards;
  setFileStatusesFrom(fonts.map((font) => ({ inputPath: font.path, ok: !font.error, error: font.error })), state.files);
  const ok = fonts.filter((font) => !font.error).length;
  setStatusText(options.convert ? "Fonts inspected and converted" : `${plural(ok, "font")} inspected`);
  return { ok, failed: fonts.length - ok };
}

async function runContact() {
  const result = await window.reprokit.createContactSheet({ files: state.files, outputDir: state.outputDir, options: contactOptions(), name: "contact-sheet" });
  const options = contactOptions();
  state.resultCards = [
    resultCard({ title: basename(result.outputPath), tone: "ok", lines: [{ text: `${plural(state.files.length, "frame")} → 1 sheet`, cls: "strong" }, { text: [options.stock, options.frameSize, options.resolution, options.background].join(" · ").toUpperCase(), cls: "data" }], revealPath: result.outputPath })
  ];
  state.fileStatuses.clear();
  setStatusText("Contact sheet created");
  return { ok: state.files.length, failed: 0 };
}

async function runMetadata() {
  if ($("#metadataWrite").checked) {
    const apply = confirm(`Write metadata to ${plural(state.files.length, "image")} on the bench? This edits the files in place.`);
    if (!apply) {
      setStatusText("Metadata write cancelled.");
      state.fileStatuses.clear();
      return { ok: 0, failed: 0, cancelled: true };
    }
    const response = await window.reprokit.writeMetadata({ files: state.files, fields: metadataFields() });
    if (response.error) {
      state.resultCards = [resultCard({ title: "Metadata", tone: "bad", lines: [{ text: response.error, cls: "error" }] })];
      setStatusText(response.error);
      state.fileStatuses.clear();
      return { ok: 0, failed: state.files.length };
    }
    state.resultCards = response.results.map((item) => resultCard({ title: basename(item.inputPath), tone: item.ok ? "ok" : "bad", lines: [item.ok ? "Metadata written." : { text: item.error, cls: "error" }], revealPath: item.ok ? item.inputPath : "" }));
    setFileStatusesFrom(response.results);
    const ok = response.results.filter((item) => item.ok).length;
    setStatusText(`${plural(ok, "image")} updated`);
    return { ok, failed: response.results.length - ok };
  }
  const items = await window.reprokit.inspectImages({ files: state.files });
  state.resultCards = items.map((item) =>
    resultCard({
      title: item.name,
      tone: item.error ? "bad" : "ok",
      stampText: item.error ? "Failed" : "Read",
      lines: item.error
        ? [{ text: item.error, cls: "error" }]
        : [
            { text: [item.camera, item.lens].filter(Boolean).join(" · ") || "No camera metadata", cls: "strong" },
            { text: [item.aperture, item.exposure, item.iso, item.focalLength].filter(Boolean).join(" · ") || "No exposure data", cls: "data" },
            { text: [`${item.width || "-"}×${item.height || "-"}`, (item.format || "").toUpperCase(), item.space, item.sizeLabel].filter(Boolean).join(" · "), cls: "data" }
          ]
    })
  );
  setFileStatusesFrom(items.map((item) => ({ inputPath: item.path, ok: !item.error, error: item.error })));
  const ok = items.filter((item) => !item.error).length;
  setStatusText(`${plural(ok, "image")} inspected`);
  return { ok, failed: items.length - ok };
}

async function runHandoff() {
  const name = $("#packName").value || "ReproKit-Handoff";
  const result = await window.reprokit.createHandoffPack({ files: state.files, outputDir: state.outputDir, name });
  state.resultCards = [
    resultCard({ title: basename(result.outputPath), tone: "ok", lines: [{ text: "ZIP handoff pack", cls: "strong" }, { text: "images · fonts · docs · assets + README", cls: "data" }], revealPath: result.outputPath }),
    resultCard({ title: basename(result.folderPath), tone: "ok", stampText: "Folder", lines: [{ text: "Editable handoff folder", cls: "strong" }], revealPath: result.folderPath })
  ];
  state.fileStatuses.clear();
  setStatusText("Handoff pack created");
  return { ok: state.files.length, failed: 0 };
}

/* ---------- Photocopy Hell live preview ---------- */
// The preview runs XeroxCore (renderer/xerox-core.js) on the same greyscale pixels the export
// uses, at the copier's own resolution, so what you see is what gets exported.

const COPY_PAPER_RGB = { white: [255, 255, 255], grey: [222, 222, 218], warm: [240, 230, 208], pink: [245, 214, 216], yellow: [246, 232, 160] };
const COPY_INK_RGB = [12, 12, 12];

function copyFile() {
  if (!state.files.includes(state.copy.file)) state.copy.file = state.files[0] || "";
  return state.copy.file;
}

function scheduleCopyPreview(delay = 140) {
  const file = copyFile();
  const pager = $("#copyPager");
  pager.hidden = state.files.length < 2;
  $("#copyPagerText").textContent = `${state.files.indexOf(file) + 1} of ${state.files.length}`;
  if (!file) return;
  const key = `${file}|${JSON.stringify(EFFECT_OPTIONS.photocopy())}`;
  if (key === state.copy.key) return;
  clearTimeout(state.copy.timer);
  el.copyStatus.textContent = "Copying…";
  state.copy.timer = setTimeout(() => renderCopyPreview(key), delay);
}

async function renderCopyPreview(key) {
  if (state.copy.busy) {
    state.copy.pending = key;
    return;
  }
  state.copy.busy = true;
  try {
    const options = EFFECT_OPTIONS.photocopy();
    const file = copyFile();
    const sourceKey = `${file}|${options.resolution}`;
    if (state.copy.sourceKey !== sourceKey) {
      el.copyStatus.textContent = "Loading…";
      const source = await window.reprokit.copySource({ file, resolution: options.resolution });
      if (!source || source.error) {
        el.copyStatus.textContent = source?.error || "Could not read this image";
        state.copy.key = key;
        return;
      }
      state.copy.source = source;
      state.copy.sourceKey = sourceKey;
      state.copy.cache = {};
      state.copy.original = null;
    }
    const { width, height, data } = state.copy.source;
    const luma = new Float32Array(width * height);
    for (let i = 0; i < luma.length; i += 1) luma[i] = data[i] / 255;
    const started = performance.now();
    const plane = window.XeroxCore.run(luma, width, height, options, state.copy.cache);
    const paper = COPY_PAPER_RGB[options.paper] || COPY_PAPER_RGB.white;
    const image = new ImageData(width, height);
    for (let i = 0, p = 0; i < plane.length; i += 1, p += 4) {
      const v = plane[i];
      image.data[p] = COPY_INK_RGB[0] + (paper[0] - COPY_INK_RGB[0]) * v;
      image.data[p + 1] = COPY_INK_RGB[1] + (paper[1] - COPY_INK_RGB[1]) * v;
      image.data[p + 2] = COPY_INK_RGB[2] + (paper[2] - COPY_INK_RGB[2]) * v;
      image.data[p + 3] = 255;
    }
    state.copy.result = image;
    state.copy.key = key;
    el.copyCanvas.width = width;
    el.copyCanvas.height = height;
    el.copyCanvas.style.transform = options.skew ? `rotate(${options.skew}deg) scale(0.92)` : "";
    el.copyCanvas.style.background = `rgb(${paper.join(",")})`;
    paintCopyCanvas();
    el.copyStatus.textContent = `${width}×${height} copier · ${Math.round(performance.now() - started)} ms`;
  } finally {
    state.copy.busy = false;
    if (state.copy.pending) {
      state.copy.pending = "";
      scheduleCopyPreview(0);
    }
  }
}

function paintCopyCanvas() {
  const ctx = el.copyCanvas.getContext("2d");
  if (state.copy.holding && state.copy.source) {
    if (!state.copy.original) {
      const { width, height, data } = state.copy.source;
      const image = new ImageData(width, height);
      for (let i = 0, p = 0; i < data.length; i += 1, p += 4) {
        image.data[p] = image.data[p + 1] = image.data[p + 2] = data[i];
        image.data[p + 3] = 255;
      }
      state.copy.original = image;
    }
    ctx.putImageData(state.copy.original, 0, 0);
  } else if (state.copy.result) {
    ctx.putImageData(state.copy.result, 0, 0);
  }
}

function stepCopyFile(delta) {
  const i = state.files.indexOf(copyFile());
  state.copy.file = state.files[(i + delta + state.files.length) % state.files.length];
  scheduleCopyPreview(0);
}

/* ---------- Studio Toolbox effects ---------- */

const num = (id) => Number($(id).value);

const EFFECT_OPTIONS = {
  photocopy: () => ({ generations: num("#copyGenerations"), darkness: num("#copyDarkness"), contrast: num("#copyContrast"), grit: num("#copyGrit"), softness: num("#copySoftness"), resolution: $("#copyResolution").value, skew: num("#copySkew"), paper: $("#copyPaper").value, specks: $("#copySpecks").checked, streaks: $("#copyStreaks").checked, edges: $("#copyEdges").checked, seed: state.copy.seed }),
  halftone: () => ({ mode: $("#htMode").value, shape: $("#htShape").value, cell: num("#htCell"), angle: num("#htAngle"), ink: $("#htInk").value, paper: $("#htPaper").value, format: $("#htFormat").value }),
  paper: () => ({ inks: [$("#inkOne").value, $("#inkTwo").value, $("#inkThree").value].filter((ink) => ink && ink !== "none"), screen: $("#paperScreen").value, paper: $("#paperStock").value, misregistration: num("#paperMisreg"), bleed: num("#paperBleed"), texture: num("#paperTexture"), grain: num("#paperGrain") }),
  dither: () => ({ algorithm: $("#ditherAlgorithm").value, palette: $("#ditherPalette").value, pixel: num("#ditherPixel"), dark: $("#ditherDark").value, light: $("#ditherLight").value }),
  grain: () => ({ look: $("#grainLook").value, grain: num("#grainAmount"), size: num("#grainSize"), halation: num("#grainHalation"), vignette: num("#grainVignette"), fade: num("#grainFade") }),
  dust: () => ({ size: $("#dustSize").value, specks: $("#dustSpecks").value, strength: num("#dustStrength") }),
  duotone: () => ({ preset: $("#duoPreset").value === "custom" ? "" : $("#duoPreset").value, dark: $("#duoDark").value, light: $("#duoLight").value, contrast: num("#duoContrast") })
};

const PAPER_PRESETS = {
  riso: { inkOne: "fluoro-pink", inkTwo: "blue", inkThree: "none", paperScreen: "grain", paperStock: "white", paperMisreg: 35, paperBleed: 15, paperTexture: 35, paperGrain: 30 },
  "riso-three": { inkOne: "fluoro-pink", inkTwo: "blue", inkThree: "yellow", paperScreen: "grain", paperStock: "white", paperMisreg: 40, paperBleed: 15, paperTexture: 35, paperGrain: 30 },
  letterpress: { inkOne: "black", inkTwo: "bright-red", inkThree: "none", paperScreen: "solid", paperStock: "cream", paperMisreg: 15, paperBleed: 60, paperTexture: 70, paperGrain: 15 },
  screenprint: { inkOne: "black", inkTwo: "orange", inkThree: "teal", paperScreen: "solid", paperStock: "kraft", paperMisreg: 55, paperBleed: 30, paperTexture: 50, paperGrain: 10 },
  newsprint: { inkOne: "black", inkTwo: "red", inkThree: "none", paperScreen: "dots", paperStock: "newsprint", paperMisreg: 25, paperBleed: 35, paperTexture: 60, paperGrain: 25 }
};

const DUO_PRESET_COLOURS = {
  "ink-paper": ["#1d1d1b", "#efe9dc"],
  "blue-pink": ["#1e2a78", "#ff7eb6"],
  "red-cream": ["#7a1712", "#f6e4c6"],
  "green-yellow": ["#0b3d2e", "#e8f27a"],
  "purple-orange": ["#2e1442", "#ff9b54"],
  cyanotype: ["#0b2a4a", "#e6eef2"]
};

function applyPaperPreset(name) {
  const preset = PAPER_PRESETS[name];
  if (!preset) return;
  Object.entries(preset).forEach(([id, value]) => {
    const node = $(`#${id}`);
    if (!node) return;
    node.value = value;
    node.dispatchEvent(new Event(node.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}

function syncEffectControls() {
  document.querySelectorAll("input.range[data-out]").forEach((range) => {
    const out = $(`#${range.dataset.out}`);
    if (out) out.textContent = `${range.value}${range.dataset.unit || ""}`;
    range.style.setProperty("--fill", `${((range.value - range.min) / (range.max - range.min)) * 100}%`);
  });
  const custom = $("#ditherPalette")?.value === "custom";
  if ($("#ditherCustom")) $("#ditherCustom").hidden = !custom;
  const duo = DUO_PRESET_COLOURS[$("#duoPreset")?.value];
  if (duo) {
    $("#duoDark").value = duo[0];
    $("#duoLight").value = duo[1];
  }
}

async function runEffect() {
  const tool = activeTool();
  const options = EFFECT_OPTIONS[tool.id]();
  const cards = [];
  let ok = 0;
  let failed = 0;
  for (const filePath of state.files) {
    state.fileStatuses.set(filePath, { status: "running" });
    render();
    const response = await window.reprokit.applyEffect({ effect: tool.id, files: [filePath], outputDir: state.outputDir, options });
    state.outputDir = response.outputDir || state.outputDir;
    (response.results || []).forEach((item) => {
      state.fileStatuses.set(filePath, { status: item.ok ? "ok" : "bad", note: item.error || "" });
      if (!item.ok) {
        failed += 1;
        cards.push(resultCard({ title: basename(filePath), tone: "bad", lines: [{ text: item.error, cls: "error" }] }));
        return;
      }
      ok += 1;
      const png = item.outputs.find((file) => /\.(png|jpe?g)$/i.test(file));
      const preview = png ? h("img", { class: "effect-preview", src: `${fileUrl(png)}?t=${Date.now()}`, alt: "", loading: "lazy" }) : null;
      cards.push(
        resultCard({
          title: basename(item.outputPath),
          tone: "ok",
          lines: [
            { text: `${item.width}×${item.height} · ${item.outputs.map((file) => extension(file).toUpperCase()).join(" + ")} · ${formatBytes(item.after)}`, cls: "strong" },
            { text: `${basename(filePath)} · ${formatSeconds(item.ms)}`, cls: "data" }
          ],
          extra: preview,
          revealPath: item.outputPath
        })
      );
    });
    if (!(response.results || []).length) {
      failed += 1;
      state.fileStatuses.set(filePath, { status: "bad", note: response.error || "Not an image" });
    }
    state.resultCards = [...cards];
    render();
  }
  setStatusText(`${plural(ok, tool.noun)} done${failed ? ` · ${failed} failed` : ""}`);
  return { ok, failed };
}

async function runIcons() {
  const platforms = ["web", "ios", "android", "macos"].filter((name) => $(`#icon_${name}`).checked);
  const options = { platforms, padding: num("#iconPadding"), radius: num("#iconRadius"), background: $("#iconBgOn").checked ? $("#iconBg").value : "transparent", appName: $("#iconAppName").value.trim() };
  const response = await window.reprokit.makeIcons({ files: state.files, outputDir: state.outputDir, options });
  state.outputDir = response.outputDir || state.outputDir;
  setFileStatusesFrom(response.results);
  state.resultCards = response.results.map((item) =>
    item.ok
      ? resultCard({ title: basename(item.outputPath), tone: "ok", lines: [{ text: `${item.count} files · ${platforms.join(", ")}`, cls: "strong" }, { text: `${basename(item.inputPath)} · ${formatSeconds(item.ms)}`, cls: "data" }], extra: h("img", { class: "effect-preview icon-preview", src: item.preview, alt: "" }), revealPath: item.outputPath })
      : resultCard({ title: basename(item.inputPath), tone: "bad", lines: [{ text: item.error, cls: "error" }] })
  );
  const ok = response.results.filter((item) => item.ok).length;
  setStatusText(`${plural(ok, "icon set")} made`);
  return { ok, failed: response.results.length - ok };
}

async function runSvgClean() {
  const options = { precision: num("#svgPrecision"), multipass: $("#svgMultipass").checked, keepIds: $("#svgKeepIds").checked, removeDimensions: $("#svgNoSize").checked, removeColours: $("#svgCurrentColor").checked, pretty: $("#svgPretty").checked };
  const response = await window.reprokit.cleanSvg({ files: state.files, outputDir: state.outputDir, options });
  state.outputDir = response.outputDir || state.outputDir;
  setFileStatusesFrom(response.results);
  let saved = 0;
  state.resultCards = response.results.map((item) => {
    if (!item.ok) return resultCard({ title: basename(item.inputPath), tone: "bad", lines: [{ text: item.error, cls: "error" }] });
    saved += item.before - item.after;
    const change = h("span", {}, `${formatBytes(item.before)} → ${formatBytes(item.after)}   `, h("span", { class: "good" }, percentChange(item.before, item.after)));
    const card = resultCard({ title: basename(item.outputPath), tone: "ok", lines: [{ node: change, cls: "strong" }], extra: h("img", { class: "effect-preview", src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.svg)}`, alt: "" }), revealPath: item.outputPath });
    const copy = h("button", { class: "btn quiet small", type: "button", onclick: async () => { await window.reprokit.copyText(item.svg); setStatusText("SVG markup copied."); } }, "Copy SVG");
    card.querySelector(".card-actions")?.append(copy);
    return card;
  });
  const ok = response.results.filter((item) => item.ok).length;
  setStatusText(`${plural(ok, "SVG")} cleaned · ${formatBytes(saved)} saved`);
  return { ok, failed: response.results.length - ok };
}

const RUNNERS = { images: runImages, rename: runRename, palette: runPalette, type: runType, contact: runContact, metadata: runMetadata, handoff: runHandoff, washer: runWasher, photocopy: runEffect, halftone: runEffect, paper: runEffect, dither: runEffect, duotone: runEffect, grain: runEffect, dust: runEffect, icons: runIcons, svgclean: runSvgClean };

let tickTimer = null;

async function runActiveTool() {
  const tool = activeTool();
  if (tool.view) {
    if (!el.runButton.disabled) viewHost(tool)?.run(tool.id);
    return;
  }
  if (el.runButton.dataset.mode === "reveal" && tool.id === "washer") {
    const first = state.files.map((filePath) => state.washer.washes.get(filePath)).find((item) => item?.ok);
    if (first) window.reprokit.revealPath(first.outputPath);
    return;
  }
  if (tool.id === "editor") {
    if (!el.runButton.disabled) drRun();
    return;
  }
  if (state.busy || state.files.length === 0) return;
  if (tool.id === "washer" && !state.exif.found) return;
  state.busy = true;
  state.stopRequested = false;
  state.lastRun = null;
  state.run = { done: 0, total: state.files.length, started: Date.now() };
  state.resultCards = [];
  nextJobNumber();
  if (!tool.perFile) markAll("running");
  setStatusText(tool.perFile ? runTally() || "Starting…" : "Working…");
  render();
  tickTimer = setInterval(() => renderTicketFoot(activeTool()), 1000);
  let summary = { ok: 0, failed: 0 };
  try {
    summary = (await RUNNERS[tool.id]()) || summary;
  } catch (error) {
    state.resultCards = [resultCard({ title: `${tool.name} failed`, tone: "bad", lines: [{ text: error.message || "Something went wrong.", cls: "error" }] })];
    setStatusText("Tool failed");
    state.fileStatuses.clear();
    summary = { ok: 0, failed: state.files.length };
  } finally {
    clearInterval(tickTimer);
    const ms = Date.now() - state.run.started;
    const stopped = state.stopRequested && state.run.done < state.run.total;
    if (!summary.preview && !summary.cancelled) state.lastRun = { ok: summary.ok, failed: summary.failed, total: tool.perFile ? state.run.total : state.files.length, ms, stopped };
    state.busy = false;
    state.stopRequested = false;
    state.run = null;
    if (tool.perFile) setStatusText(runTally() || state.statusText);
    render();
  }
}

/* ---------- Segmented controls ---------- */

function buildSegments() {
  document.querySelectorAll("select.segmented").forEach((select) => {
    const segment = h("div", { class: "segment", role: "radiogroup" });
    [...select.options].forEach((option) => {
      segment.append(
        h("button", {
          type: "button",
          role: "radio",
          "data-value": option.value,
          onclick: () => {
            select.value = option.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }, option.textContent)
      );
    });
    const sync = () => segment.querySelectorAll("button").forEach((button) => {
      const active = button.dataset.value === select.value;
      button.classList.toggle("active", active);
      button.setAttribute("aria-checked", String(active));
    });
    select.addEventListener("change", sync);
    sync();
    select.after(segment);
  });
}

function syncRange() {
  const range = $("#imageQuality");
  $("#qualityValue").textContent = range.value;
  range.style.setProperty("--fill", `${((range.value - range.min) / (range.max - range.min)) * 100}%`);
}

function populateFilmSelect() {
  $("#metaFilm").replaceChildren(...filmStocks.map((film, index) => h("option", { value: index === 0 ? "" : film }, film)));
}

/* ---------- Drag and drop ---------- */

// Tools without a bench draw themselves: Markdown (markdown.js), Glossary and Builder (stylefoundry.js).
function viewHost(tool) {
  return tool.id === "markdown" ? window.MarkdownTool : window.StyleFoundry;
}

function droppedPaths(event) {
  return Array.from(event.dataTransfer?.files || []).map((file) => window.reprokit.pathForFile(file) || file.path).filter(Boolean);
}

function setDragActive(active) {
  el.dropZone.classList.toggle("drag-over", active);
  el.dropStrip.classList.toggle("drag-over", active);
}

document.addEventListener("dragover", (event) => {
  event.preventDefault();
  const blocked = state.busy || (Boolean(activeTool().view) && !viewHost(activeTool())?.drop);
  if (event.dataTransfer) event.dataTransfer.dropEffect = blocked ? "none" : "copy";
  if (!blocked) setDragActive(true);
});
document.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) setDragActive(false);
});
document.addEventListener("drop", (event) => {
  event.preventDefault();
  setDragActive(false);
  if (state.busy) return;
  const host = activeTool().view ? viewHost(activeTool()) : null;
  if (host) host.drop?.(droppedPaths(event));
  else addFiles(droppedPaths(event));
});

/* ---------- Wiring ---------- */

async function chooseFiles() {
  if (state.busy) return;
  const tool = activeTool();
  if (tool.view) return viewHost(tool)?.open?.();
  const paths = await window.reprokit.selectFiles({ kind: expandKind(tool), title: `Choose files for ${tool.name}` });
  await addFiles(paths);
}

async function chooseOutput() {
  const folder = await window.reprokit.selectFolder();
  if (!folder) return;
  if (state.activeTool === "washer") state.washerOutputDir = folder;
  else state.outputDir = folder;
  render();
}

el.addButton.addEventListener("click", chooseFiles);
el.addMoreButton.addEventListener("click", chooseFiles);
el.dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    chooseFiles();
  }
});
el.clearButton.addEventListener("click", clearAll);
el.chooseOutputButton.addEventListener("click", chooseOutput);
el.resetOutputButton.addEventListener("click", () => {
  state.washerOutputDir = "";
  render();
});
el.openOutputButton.addEventListener("click", () => {
  const folder = state.activeTool === "washer" ? state.washerOutputDir : state.outputDir;
  if (folder) window.reprokit.openFolder(folder);
});
el.runButton.addEventListener("click", runActiveTool);
el.stopButton.addEventListener("click", () => {
  state.stopRequested = true;
  renderTicketFoot(activeTool());
});

$("#checkExifButton").addEventListener("click", async (event) => {
  event.currentTarget.textContent = "Checking…";
  await checkExifTool(true);
  $("#checkExifButton").textContent = "Check again";
});
$("#locateExifButton").addEventListener("click", async () => {
  const status = await window.reprokit.locateExiftool();
  if (status?.error) setStatusText(status.error);
  await checkExifTool(false);
});
$("#copyBrewButton").addEventListener("click", (event) => {
  window.reprokit.copyText($("#brewCommand").textContent);
  event.currentTarget.textContent = "Copied";
  setTimeout(() => ($("#copyBrewButton").textContent = "Copy"), 1200);
});

// Any ticket change refreshes the ticket stub; specific fields refresh previews.
document.querySelector(".ticket-body").addEventListener("input", () => renderTicket());
document.querySelector(".ticket-body").addEventListener("change", () => renderTicket());
$("#imageQuality").addEventListener("input", syncRange);
document.querySelectorAll("input.range[data-out]").forEach((range) => range.addEventListener("input", syncEffectControls));
$("#paperPreset").addEventListener("change", (event) => applyPaperPreset(event.target.value));
["#ditherPalette", "#duoPreset"].forEach((id) => $(id).addEventListener("change", syncEffectControls));
["#duoDark", "#duoLight"].forEach((id) => $(id).addEventListener("input", () => { $("#duoPreset").value = "custom"; }));
syncEffectControls();
["renamePrefix", "renameSuffix", "renameStart", "renamePadding", "renameFind", "renameReplace", "caseMode", "sequence", "spacesToHyphens", "figmaPreset"].forEach((id) => {
  $(`#${id}`).addEventListener("input", updateRenamePreview);
  $(`#${id}`).addEventListener("change", updateRenamePreview);
});
["sheetColumns", "sheetWidth", "sheetFormat", "sheetResolution", "sheetBackground", "sheetStock", "sheetFrameSize", "sheetLabels", "sheetFrame"].forEach((id) => {
  $(`#${id}`).addEventListener("change", () => state.files.length && state.activeTool === "contact" && renderContactPreview());
  $(`#${id}`).addEventListener("input", () => state.files.length && state.activeTool === "contact" && renderContactPreview());
});

// Photocopy Hell: every control repaints the live preview; nothing is written until export.
$('[data-settings="photocopy"]').addEventListener("input", () => state.activeTool === "photocopy" && state.files.length && scheduleCopyPreview());
$('[data-settings="photocopy"]').addEventListener("change", () => state.activeTool === "photocopy" && state.files.length && scheduleCopyPreview());
$("#copyPrev").addEventListener("click", () => stepCopyFile(-1));
$("#copyNext").addEventListener("click", () => stepCopyFile(1));
$("#copyReseed").addEventListener("click", () => {
  state.copy.seed = 1 + Math.floor(Math.random() * 99999);
  scheduleCopyPreview(0);
  renderTicket();
});
const holdCopy = (on) => {
  state.copy.holding = on;
  paintCopyCanvas();
};
$("#copyHold").addEventListener("pointerdown", () => holdCopy(true));
["pointerup", "pointerleave", "pointercancel"].forEach((type) => $("#copyHold").addEventListener(type, () => state.copy.holding && holdCopy(false)));

/* ---------- Appearance ---------- */
function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  const toggle = $("#themeToggle");
  if (toggle) toggle.textContent = next === "light" ? "Dark mode" : "Light mode";
}

applyTheme(document.documentElement.dataset.theme);
window.reprokit.onThemeChange(applyTheme);
$("#themeToggle").addEventListener("click", async () => {
  const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  applyTheme(await window.reprokit.setTheme(current === "light" ? "dark" : "light"));
});

window.reprokit.onMenuCommand((command) => {
  if (command === "add-files") chooseFiles();
  if (command === "choose-output") chooseOutput();
  if (command === "run-tool") runActiveTool();
  if (command === "clear") clearAll();
  if (command.startsWith("md-")) {
    if (state.activeTool !== "markdown") {
      if (command !== "md-new" || state.busy) return;
      switchTool("markdown");
    }
    window.MarkdownTool?.command(command.slice(3));
  }
});

// ⌘⌫ clears the list, except in a text field, where it keeps deleting to the line start.
document.addEventListener("keydown", (event) => {
  if (!event.metaKey || event.key !== "Backspace" || event.altKey || event.shiftKey) return;
  const target = event.target;
  if (target?.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable='']")) return;
  event.preventDefault();
  clearAll();
});

/* ---------- Boot ---------- */

hydrateIcons();
populateFilmSelect();
buildSegments();
drBindTicket();
if (state.activeTool === "editor") drLoadOnce();
syncRange();
renderJobNumber();
updateRenamePreview();
render();

window.reprokit.getDefaultOutput().then((folder) => {
  state.outputDir = folder;
  render();
});
checkExifTool();

// Design/QA hook: ?tool=<id>&files=<path>|<path> preloads real files on the bench.
if (routeParams.get("files")) addFiles(routeParams.get("files").split("|"));
