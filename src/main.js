const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, nativeTheme, shell, screen } = require("electron");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const sharp = require("sharp");
const exifr = require("exifr");
const fontkit = require("fontkit");
const { createFont } = require("fonteditor-core");
const PDFDocument = require("pdfkit");
const archiver = require("archiver");
const washer = require("./washer");
const { Worker } = require("node:worker_threads");
const { EFFECTS, PHOTO_EXT, photoFormat, loadCopySource } = require("./effects");
const devtools = require("./devtools");
const darkroom = require("./darkroom/editor");
const markdown = require("./markdown");

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".tif", ".tiff", ".bmp", ".avif", ".heic", ".heif", ".webp"]);
const FONT_EXTENSIONS = new Set([".otf", ".ttf", ".woff", ".woff2"]);
const CONVERTIBLE_FONT_EXTENSIONS = new Set([".otf", ".ttf"]);
const JSON_EXTENSIONS = new Set([".json"]);
const SVG_EXTENSIONS = new Set([".svg"]);
const RAW_EXTENSIONS = new Set([".nef", ".nrw", ".cr2", ".cr3", ".crw", ".arw", ".srf", ".sr2", ".raf", ".orf", ".rw2", ".pef", ".dng", ".3fr", ".iiq", ".erf", ".mos", ".mrw", ".x3f", ".srw", ".rwl"]);
const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".heic", ".heif", ".avif", ...RAW_EXTENSIONS]);
const DOC_EXTENSIONS = new Set([".pdf", ".txt", ".md", ".doc", ".docx", ".rtf"]);
const FRAME_INSETS = {
  left: 0.025,
  top: 0.15,
  right: 0.025,
  bottom: 0.16
};
const CONTACT_FRAME_INSETS = {
  "35mm": { left: 0.04, top: 0.17, right: 0.04, bottom: 0.18 },
  "120mm": { left: 0, top: 0.036, right: 0, bottom: 0.07 },
  "dx": { left: 0, top: 0, right: 0, bottom: 0 }
};
const CONTACT_FRAME_RATIOS = {
  BW: { "35mm": 1462 / 1008, "120mm": 1434 / 1008, dx: 1.32 },
  C41: { "35mm": 1421 / 1008, "120mm": 1410 / 1008, dx: 1.32 },
  E6: { "35mm": 1421 / 1008, "120mm": 1410 / 1008, dx: 1.32 },
  DIGITAL: { "35mm": 1.32, "120mm": 1.32, dx: 1.18 }
};
const CONTACT_DIGITAL_IMAGE_RATIOS = {
  "35mm": 2 / 3,
  "120mm": 1,
  dx: 2 / 3
};
const CONTACT_FRAME_FILES = {
  BW: {
    "35mm": "bw-35mm-frame.png",
    "120mm": "bw-120mm.png"
  },
  C41: {
    "35mm": "colr-35mm-frame.png",
    "120mm": "color-120mm-frame.png"
  },
  E6: {
    "35mm": "colr-35mm-frame.png",
    "120mm": "color-120mm-frame.png"
  }
};
const CAPTION_REFERENCE_WIDTH = 1976;
const IMAGE_PRESETS = {
  "ddnc-shop": [
    { suffix: "ddnc-main-desktop", label: "DDNC main desktop", orientation: "portrait", width: 528, height: 793 },
    { suffix: "ddnc-main-mobile", label: "DDNC main mobile", orientation: "portrait", width: 360, height: 541 },
    { suffix: "ddnc-thumbnail", label: "DDNC product thumbnail", orientation: "portrait", width: 275, height: 305 },
    { suffix: "ddnc-landscape-desktop", label: "DDNC landscape desktop", orientation: "landscape", width: 793, height: 528 },
    { suffix: "ddnc-landscape-mobile", label: "DDNC landscape mobile", orientation: "landscape", width: 541, height: 360 },
    { suffix: "ddnc-landscape-thumbnail", label: "DDNC landscape thumbnail", orientation: "landscape", width: 305, height: 275 }
  ]
};

let mainWindow;

/* ---------- Appearance (dark default, light from the "Alt · Native macOS" design) ---------- */
const THEMES = { dark: "#141413", light: "#f2f1ee" };
let theme = "dark";

function prefsPath() {
  return path.join(app.getPath("userData"), "prefs.json");
}

function loadTheme() {
  try {
    const saved = JSON.parse(fsSync.readFileSync(prefsPath(), "utf8")).theme;
    if (THEMES[saved]) theme = saved;
  } catch {
    theme = "dark";
  }
  nativeTheme.themeSource = theme;
}

function setTheme(next) {
  if (!THEMES[next] || next === theme) return theme;
  theme = next;
  nativeTheme.themeSource = theme;
  let prefs = {};
  try {
    prefs = JSON.parse(fsSync.readFileSync(prefsPath(), "utf8")) || {};
  } catch {}
  try {
    fsSync.writeFileSync(prefsPath(), JSON.stringify({ ...prefs, theme }, null, 2));
  } catch (error) {
    console.error("Could not save appearance", error);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(THEMES[theme]);
    mainWindow.webContents.send("theme-changed", theme);
  }
  createMenu();
  return theme;
}

ipcMain.handle("set-theme", (_event, next) => setTheme(next));

function createWindow() {
  const { width: displayWidth, height: displayHeight } = screen.getPrimaryDisplay().workAreaSize;
  const windowWidth = Math.floor(displayWidth * 0.8);
  const windowHeight = Math.floor(displayHeight * 0.8);
  mainWindow = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    minWidth: Math.min(1120, displayWidth),
    minHeight: Math.min(680, displayHeight),
    center: true,
    title: "ReproKit",
    backgroundColor: THEMES[theme],
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: [`--reprokit-theme=${theme}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

function sendMenuCommand(command) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("menu-command", command);
}

function createMenu() {
  const template = [
    ...(process.platform === "darwin"
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" }
            ]
          }
        ]
      : []),
    {
      label: "File",
      submenu: [
        { label: "Add files...", accelerator: "CmdOrCtrl+O", click: () => sendMenuCommand("add-files") },
        { label: "Choose output folder...", accelerator: "CmdOrCtrl+Shift+O", click: () => sendMenuCommand("choose-output") },
        { type: "separator" },
        { label: "Run current tool", accelerator: "CmdOrCtrl+Enter", click: () => sendMenuCommand("run-tool") },
        // Not registered, so ⌘⌫ still deletes to the line start in text fields; the renderer clears the list outside them.
        { label: "Clear list", accelerator: "CmdOrCtrl+Backspace", registerAccelerator: false, click: () => sendMenuCommand("clear") },
        { type: "separator" },
        { label: "New Markdown", accelerator: "CmdOrCtrl+N", click: () => sendMenuCommand("md-new") },
        { label: "Save Markdown", accelerator: "CmdOrCtrl+S", click: () => sendMenuCommand("md-save") },
        { label: "Save Markdown as...", accelerator: "CmdOrCtrl+Shift+S", click: () => sendMenuCommand("md-save-as") },
        { type: "separator" },
        process.platform === "darwin" ? { role: "close" } : { role: "quit" }
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        {
          label: "Appearance",
          submenu: [
            { label: "Dark", type: "radio", checked: theme === "dark", click: () => setTheme("dark") },
            { label: "Light", type: "radio", checked: theme === "light", click: () => setTheme("light") }
          ]
        },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, ...(process.platform === "darwin" ? [{ role: "front" }] : [])]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  app.setName("ReproKit");
  washer.init(app.getPath("userData"));
  loadTheme();
  // Glossary and Builder (ported from Style Foundry) are ES modules; their IPC is ready before the window.
  try {
    const styleFoundry = await import(pathToFileURL(path.join(__dirname, "stylefoundry", "bridge.js")).href);
    await styleFoundry.register(ipcMain, { app, dialog, shell });
  } catch (error) {
    console.error("Style Foundry tools could not start:", error);
  }
  createMenu();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

function isImage(filePath) {
  return IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isFont(filePath) {
  return FONT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isJson(filePath) {
  return JSON_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isSvg(filePath) {
  return SVG_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isSupportedForKind(filePath, kind) {
  if (kind === "images") return isImage(filePath);
  if (kind === "art") return isImage(filePath) || isSvg(filePath);
  if (kind === "svg") return isSvg(filePath);
  if (kind === "photos") return PHOTO_EXTENSIONS.has(path.extname(filePath).toLowerCase());
  if (kind === "fonts") return isFont(filePath);
  if (kind === "json") return isJson(filePath);
  return true;
}

async function expandPaths(paths, kind) {
  const output = [];
  for (const itemPath of paths || []) {
    try {
      const stat = await fs.stat(itemPath);
      if (stat.isDirectory()) {
        const entries = await fs.readdir(itemPath);
        const nested = await expandPaths(entries.map((entry) => path.join(itemPath, entry)), kind);
        output.push(...nested);
      } else if (stat.isFile() && isSupportedForKind(itemPath, kind)) {
        output.push(itemPath);
      }
    } catch {
      // Ignore unreadable files and folders during batch expansion.
    }
  }
  return [...new Set(output)];
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function defaultOutputFolder() {
  return path.join(app.getPath("pictures"), "ReproKit Output");
}

async function bundledDesignPath(...segments) {
  const candidates = [
    path.join(process.resourcesPath || "", "app.asar.unpacked", "design", ...segments),
    path.join(app.getAppPath(), "design", ...segments),
    path.join(__dirname, "..", "design", ...segments)
  ];
  for (const candidate of candidates) {
    if (candidate && (await exists(candidate))) return candidate;
  }
  return null;
}

async function bundledFramePath(stock, size) {
  const fileName = CONTACT_FRAME_FILES[stock]?.[size];
  return fileName ? bundledDesignPath("frames", fileName) : null;
}

async function contactFramePreview(options = {}) {
  const stock = options.stock || "C41";
  const frameSize = options.frameSize || "35mm";
  const framePath = options.frame === false ? null : await bundledFramePath(stock, frameSize);
  if (!framePath) {
    return {
      ok: true,
      stock,
      frameSize,
      label: `${stock} / ${frameSize}`,
      dataUri: ""
    };
  }
  const buffer = await fs.readFile(framePath);
  const metadata = await sharp(buffer).metadata();
  return {
    ok: true,
    stock,
    frameSize,
    label: `${stock} / ${frameSize}`,
    ratio: metadata.width && metadata.height ? metadata.height / metadata.width : null,
    insets: CONTACT_FRAME_INSETS[frameSize] || FRAME_INSETS,
    dataUri: `data:image/png;base64,${buffer.toString("base64")}`
  };
}

async function bundledFontDataUri(packageName, fileName) {
  const candidates = [
    path.join(app.getAppPath(), "node_modules", packageName, "files", fileName),
    path.join(__dirname, "..", "node_modules", packageName, "files", fileName)
  ];
  for (const candidate of candidates) {
    try {
      const buffer = await fs.readFile(candidate);
      return `data:font/woff;base64,${buffer.toString("base64")}`;
    } catch {
      // Try the next packaged font location.
    }
  }
  return "";
}

let captionFontCache = null;

async function captionFonts() {
  if (!captionFontCache) {
    captionFontCache = {
      jetBrainsBold: await bundledFontDataUri("@fontsource/jetbrains-mono", "jetbrains-mono-latin-700-normal.woff"),
      ibmPlexRegular: await bundledFontDataUri("@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-400-normal.woff")
    };
  }
  return captionFontCache;
}

function sanitizeSegment(value) {
  return String(value || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 90);
}

async function uniquePath(dir, baseName, extension) {
  const safeBase = sanitizeSegment(baseName) || "reprokit-output";
  let candidate = path.join(dir, `${safeBase}${extension}`);
  let count = 1;
  while (await exists(candidate)) {
    candidate = path.join(dir, `${safeBase}-${String(count).padStart(2, "0")}${extension}`);
    count += 1;
  }
  return candidate;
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
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function execFilePromise(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr || error.message));
        return;
      }
      resolve(stdout);
    });
  });
}

function imageOptionsFor(format, options) {
  const quality = Number(options.quality) || 82;
  if (format === "webp") return { quality, effort: Number(options.effort) || 4, lossless: Boolean(options.lossless) };
  if (format === "avif") return { quality, effort: Number(options.effort) || 4, lossless: Boolean(options.lossless) };
  if (format === "jpeg") return { quality, chromaSubsampling: "4:4:4", progressive: true, optimiseCoding: true };
  if (format === "png") return { compressionLevel: 9, palette: Boolean(options.palettePng) };
  if (format === "tiff") return { quality };
  return {};
}

function applyFormat(pipeline, format, options) {
  if (format === "jpg") return pipeline.jpeg(imageOptionsFor("jpeg", options));
  if (format === "jpeg") return pipeline.jpeg(imageOptionsFor("jpeg", options));
  if (format === "png") return pipeline.png(imageOptionsFor("png", options));
  if (format === "avif") return pipeline.avif(imageOptionsFor("avif", options));
  if (format === "tiff") return pipeline.tiff(imageOptionsFor("tiff", options));
  return pipeline.webp(imageOptionsFor("webp", options));
}

async function processImageFile(inputPath, outputDir, options) {
  const parsed = path.parse(inputPath);
  const format = options.format || "webp";
  const extension = `.${format === "jpg" ? "jpg" : format}`;
  const outputPath = await uniquePath(outputDir, parsed.name, extension);
  let pipeline = sharp(inputPath, { animated: true, failOn: "none", limitInputPixels: false }).rotate();

  if (Number(options.longestEdge) > 0) {
    pipeline = pipeline.resize({
      width: Number(options.longestEdge),
      height: Number(options.longestEdge),
      fit: "inside",
      withoutEnlargement: Boolean(options.noUpscale)
    });
  } else if (Number(options.width) > 0 || Number(options.height) > 0) {
    pipeline = pipeline.resize({
      width: Number(options.width) || null,
      height: Number(options.height) || null,
      fit: options.fit || "inside",
      withoutEnlargement: Boolean(options.noUpscale)
    });
  }

  if (options.keepMetadata) pipeline = pipeline.keepMetadata();
  await applyFormat(pipeline, format, options).toFile(outputPath);

  const inputStat = await fs.stat(inputPath);
  const outputStat = await fs.stat(outputPath);
  const metadata = await sharp(outputPath).metadata();
  return {
    inputPath,
    outputPath,
    ok: true,
    before: inputStat.size,
    after: outputStat.size,
    saved: inputStat.size - outputStat.size,
    dimensions: `${metadata.width || ""} x ${metadata.height || ""}`
  };
}

async function processImagePreset(inputPath, outputDir, options) {
  const orientation = options.orientation === "landscape" ? "landscape" : "portrait";
  const variants = (IMAGE_PRESETS[options.preset] || []).filter((variant) => !variant.orientation || variant.orientation === orientation);
  const parsed = path.parse(inputPath);
  const format = options.format || "webp";
  const extension = `.${format === "jpg" ? "jpg" : format}`;
  const inputStat = await fs.stat(inputPath);
  const results = [];

  for (const variant of variants) {
    const outputPath = await uniquePath(outputDir, `${parsed.name}-${variant.suffix}`, extension);
    let pipeline = sharp(inputPath, { animated: true, failOn: "none", limitInputPixels: false })
      .rotate()
      .resize(variant.width, variant.height, {
        fit: "cover",
        position: "center"
      });

    if (options.keepMetadata) pipeline = pipeline.keepMetadata();
    await applyFormat(pipeline, format, options).toFile(outputPath);

    const outputStat = await fs.stat(outputPath);
    results.push({
      inputPath,
      outputPath,
      ok: true,
      before: inputStat.size,
      after: outputStat.size,
      saved: inputStat.size - outputStat.size,
      dimensions: `${variant.width} x ${variant.height}`,
      variant: variant.label
    });
  }

  return results;
}

function cleanBaseName(name, options) {
  let value = name;
  if (options.figmaPreset) {
    value = value
      .replace(/@\d+x/gi, "")
      .replace(/\s*copy\s*\d*/gi, "")
      .replace(/frame\s*\d*/gi, "")
      .replace(/group\s*\d*/gi, "")
      .replace(/\s*-\s*/g, "-");
  }
  if (options.find) value = value.replaceAll(options.find, options.replace || "");
  if (options.removeBrackets) value = value.replace(/\[[^\]]*\]|\([^)]*\)/g, "");
  if (options.spacesToHyphens) value = value.replace(/\s+/g, "-");
  if (options.underscoresToHyphens) value = value.replace(/_+/g, "-");
  value = value.replace(/[^a-zA-Z0-9 ._-]/g, "").replace(/[-_ ]{2,}/g, "-").replace(/^-+|-+$/g, "");
  if (options.caseMode === "lower") value = value.toLowerCase();
  if (options.caseMode === "upper") value = value.toUpperCase();
  if (options.caseMode === "title") {
    value = value
      .toLowerCase()
      .replace(/(^|[-_ ])([a-z])/g, (_match, sep, letter) => `${sep}${letter.toUpperCase()}`);
  }
  return sanitizeSegment(value) || "asset";
}

function renameTargets(files, options) {
  const start = Number(options.start) || 1;
  const padding = Number(options.padding) || 2;
  return files.map((filePath, index) => {
    const parsed = path.parse(filePath);
    const seq = String(start + index).padStart(padding, "0");
    const cleanName = cleanBaseName(parsed.name, options);
    const prefix = options.prefix ? `${sanitizeSegment(options.prefix)}-` : "";
    const suffix = options.suffix ? `-${sanitizeSegment(options.suffix)}` : "";
    const sequence = options.sequence ? `-${seq}` : "";
    const targetName = `${prefix}${cleanName}${suffix}${sequence}${parsed.ext.toLowerCase()}`;
    return {
      inputPath: filePath,
      outputPath: path.join(parsed.dir, targetName),
      from: parsed.base,
      to: targetName
    };
  });
}

async function getImageInspection(filePath) {
  const [metadata, stat] = await Promise.all([sharp(filePath, { failOn: "none", limitInputPixels: false }).metadata(), fs.stat(filePath)]);
  let exif = {};
  try {
    exif = (await exifr.parse(filePath, { pick: ["Make", "Model", "LensModel", "FNumber", "ExposureTime", "ISO", "FocalLength", "CreateDate"] })) || {};
  } catch {
    exif = {};
  }
  return {
    path: filePath,
    name: path.basename(filePath),
    format: metadata.format || path.extname(filePath).replace(".", ""),
    width: metadata.width,
    height: metadata.height,
    space: metadata.space,
    channels: metadata.channels,
    density: metadata.density,
    size: stat.size,
    sizeLabel: formatBytes(stat.size),
    camera: [exif.Make, exif.Model].filter(Boolean).join(" "),
    lens: exif.LensModel || "",
    exposure: exif.ExposureTime ? `1/${Math.round(1 / Number(exif.ExposureTime))}` : "",
    aperture: exif.FNumber ? `f/${exif.FNumber}` : "",
    iso: exif.ISO ? `ISO ${exif.ISO}` : "",
    focalLength: exif.FocalLength ? `${exif.FocalLength}mm` : "",
    created: exif.CreateDate ? String(exif.CreateDate) : ""
  };
}

async function getFileInfo(filePath) {
  const stat = await fs.stat(filePath);
  const info = {
    path: filePath,
    name: path.basename(filePath),
    ext: path.extname(filePath).replace(".", "").toLowerCase(),
    size: stat.size,
    sizeLabel: formatBytes(stat.size)
  };
  if (isImage(filePath)) {
    try {
      const metadata = await sharp(filePath, { failOn: "none", limitInputPixels: false }).metadata();
      info.width = metadata.width;
      info.height = metadata.height;
      info.format = metadata.format || info.ext;
    } catch {
      // Non-fatal: keep the file row usable without dimensions.
    }
  }
  return info;
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

async function extractPalette(filePath, count = 8) {
  const { data, info } = await sharp(filePath, { failOn: "none", limitInputPixels: false })
    .resize(120, 120, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const buckets = new Map();
  for (let index = 0; index < data.length; index += info.channels * 3) {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    if (r === undefined || g === undefined || b === undefined) continue;
    const key = [Math.round(r / 24) * 24, Math.round(g / 24) * 24, Math.round(b / 24) * 24].join(",");
    const current = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0 };
    current.r += r;
    current.g += g;
    current.b += b;
    current.count += 1;
    buckets.set(key, current);
  }
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, count)
    .map((bucket, index) => {
      const r = Math.round(bucket.r / bucket.count);
      const g = Math.round(bucket.g / bucket.count);
      const b = Math.round(bucket.b / bucket.count);
      return { name: `color-${String(index + 1).padStart(2, "0")}`, hex: rgbToHex(r, g, b), rgb: `rgb(${r}, ${g}, ${b})` };
    });
}

async function inspectFont(filePath) {
  const font = await fontkit.open(filePath);
  const stat = await fs.stat(filePath);
  const family = font.familyName || path.parse(filePath).name;
  const style = font.subfamilyName || "Regular";
  const weight = font["OS/2"]?.usWeightClass || "";
  const extension = path.extname(filePath).toLowerCase().replace(".", "");
  return {
    path: filePath,
    name: path.basename(filePath),
    family,
    style,
    fullName: font.fullName || `${family} ${style}`,
    weight,
    glyphs: font.numGlyphs || "",
    format: extension,
    sizeLabel: formatBytes(stat.size),
    css: `@font-face {\n  font-family: '${family.replaceAll("'", "")}';\n  src: url('./${path.basename(filePath)}') format('${extension === "ttf" ? "truetype" : extension === "otf" ? "opentype" : extension}');\n  font-weight: ${weight || "400"};\n  font-style: ${style.toLowerCase().includes("italic") ? "italic" : "normal"};\n  font-display: swap;\n}`
  };
}

async function convertFontFile(filePath, outputDir, options) {
  const extension = path.extname(filePath).toLowerCase();
  if (!CONVERTIBLE_FONT_EXTENSIONS.has(extension)) {
    throw new Error("Only TTF and OTF fonts can be converted in this build.");
  }
  const sourceType = extension.replace(".", "");
  const targetType = options.format || "woff";
  const fontBuffer = await fs.readFile(filePath);
  const font = createFont(fontBuffer, { type: sourceType });
  const outputBuffer = font.write({ type: targetType });
  const parsed = path.parse(filePath);
  const outputPath = await uniquePath(outputDir, parsed.name, `.${targetType}`);
  await fs.writeFile(outputPath, Buffer.from(outputBuffer));
  const stat = await fs.stat(outputPath);
  return {
    inputPath: filePath,
    outputPath,
    ok: true,
    sizeLabel: formatBytes(stat.size)
  };
}

function svgEscape(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanCaptionToken(value) {
  return String(value || "")
    .replace(/\.[^.]+$/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stockDisplayName(value) {
  return cleanCaptionToken(value)
    .replace(/\b(kodak|fujifilm|fuji|ilford|agfa|harman|konica|foma)\b/gi, "")
    .replace(/\bplus\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stockCode(value) {
  return stockDisplayName(value).replace(/[^a-z0-9]+/gi, ".").replace(/^\.+|\.+$/g, "").toUpperCase();
}

function isoFromFilm(value) {
  const match = String(value || "").match(/\b(25|50|64|100|125|160|200|320|400|640|800|1200|1600|3200)\b/);
  return match ? match[1] : "";
}

function parseRollFolder(filePath) {
  const parts = filePath.split(path.sep).reverse();
  for (const part of parts) {
    const match = part.match(/Vol\s*\d+\s*-\s*Roll\s*(\d+)\s*-\s*([^-]+)\s*-\s*([^-]+)\s*-\s*(.+)$/i);
    if (match) {
      return {
        roll: match[1].trim(),
        process: match[2].trim(),
        camera: match[3].trim(),
        film: match[4].trim()
      };
    }
  }
  return null;
}

function filmFromComment(value) {
  const match = String(value || "").match(/Film:\s*([^|]+)/i);
  return match ? match[1].trim() : "";
}

function yearFromDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getFullYear()) ? String(date.getFullYear()) : "";
}

async function contactCaptionData(filePath) {
  const parsedRoll = parseRollFolder(filePath);
  let metadata = {};
  try {
    metadata =
      (await exifr.parse(filePath, {
        pick: ["Make", "Model", "ISO", "CreateDate", "DateTimeOriginal", "UserComment", "Description"]
      })) || {};
  } catch {
    metadata = {};
  }

  const stat = await fs.stat(filePath);
  const film = filmFromComment(metadata.UserComment) || filmFromComment(metadata.Description) || parsedRoll?.film || "";
  const camera = [metadata.Make, metadata.Model].filter(Boolean).join(" ") || parsedRoll?.camera || "";
  const iso = metadata.ISO ? String(metadata.ISO) : isoFromFilm(film);
  const year = yearFromDate(metadata.DateTimeOriginal || metadata.CreateDate) || yearFromDate(stat.mtime);
  const fallbackTitle = cleanCaptionToken(path.basename(filePath)).replace(/\s+/g, "-").toUpperCase();
  const title = parsedRoll ? `R${parsedRoll.roll} - ${parsedRoll.process}.${parsedRoll.camera}.${stockCode(film)}`.toUpperCase() : fallbackTitle;

  return {
    title,
    camera: camera ? camera.toUpperCase() : "UNKNOWN",
    film: film ? stockDisplayName(film).toUpperCase() : "UNKNOWN",
    iso: iso || "UNKNOWN",
    year: year || "UNKNOWN"
  };
}

function captionTextLines(value, maxChars, maxLines = 2) {
  const words = String(value || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length ? lines : [String(value || "")];
}

async function captionSvg(filePath, width, height, theme = "dark") {
  const data = await contactCaptionData(filePath);
  const fonts = await captionFonts();
  const isLight = theme === "light";
  const background = isLight ? "#f7f7f5" : "#000000";
  const titleColor = isLight ? "#111111" : "#f7f7f5";
  const metaColor = isLight ? "#62625b" : "#c7c7be";
  const scale = width / CAPTION_REFERENCE_WIDTH;
  const titleSize = Math.max(20, Math.min(82, Math.round(82 * scale)));
  const metaSize = Math.max(14, Math.min(62, Math.round(62 * scale)));
  let lineHeight = Math.max(17, Math.min(56, Math.round(56 * scale)));
  if (width < CAPTION_REFERENCE_WIDTH) lineHeight = Math.max(lineHeight, Math.round(metaSize * 1.12));
  const left = Math.round(width * 0.062);
  const titleTop = Math.round(height * 0.28);
  const titleLines = captionTextLines(data.title, Math.max(18, Math.floor((width - left * 2) / (titleSize * 0.63))), 2);
  const metaLines = [`CAMERA: ${data.camera}`, `FILM: ${data.film}`, `ISO: ${data.iso}`, `YEAR: ${data.year}`];
  const titleBlockBottom = titleTop + Math.max(1, titleLines.length) * Math.round(titleSize * 1.08);
  const metaTop = Math.max(Math.round(height * 0.52), titleBlockBottom + Math.round(metaSize * 0.75));

  const fontCss = `
    ${fonts.jetBrainsBold ? `@font-face{font-family:JetBrainsMonoCaption;src:url('${fonts.jetBrainsBold}');font-weight:700;}` : ""}
    ${fonts.ibmPlexRegular ? `@font-face{font-family:IBMPlexMonoCaption;src:url('${fonts.ibmPlexRegular}');font-weight:400;}` : ""}
  `;
  const titleText = titleLines
    .map((line, index) => `<text x="${left}" y="${titleTop + index * Math.round(titleSize * 1.08)}" font-family="JetBrainsMonoCaption, monospace" font-size="${titleSize}" font-weight="700" letter-spacing="0.26" fill="${titleColor}">${svgEscape(line)}</text>`)
    .join("");
  const metadataText = metaLines
    .map((line, index) => `<text x="${left}" y="${metaTop + index * lineHeight}" font-family="IBMPlexMonoCaption, monospace" font-size="${metaSize}" letter-spacing="0.26" fill="${metaColor}">${svgEscape(line)}</text>`)
    .join("");

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><defs><style>${fontCss}</style></defs><rect width="100%" height="100%" fill="${background}"/>${titleText}${metadataText}</svg>`;
}

function wrapText(value, maxChars, maxLines = 2) {
  const words = String(value || "").split(/[\s_-]+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(0, maxChars - 1))}...`;
  }
  return lines;
}

async function makeContactSheetPng(files, outputPath, options) {
  const columns = Math.max(1, Number(options.columns) || 4);
  const resolutionScale = options.resolution === "print" ? 2 : 1;
  const thumbWidth = Math.max(120, Number(options.thumbWidth) || 260) * resolutionScale;
  const stock = options.stock || "C41";
  const frameSize = options.frameSize || "35mm";
  const theme = options.background || "dark";
  const background = theme === "light" ? "#f7f7f5" : "#141414";
  const framePath = options.frame === false ? null : await bundledFramePath(stock, frameSize);
  const frameMetadata = framePath ? await sharp(framePath).metadata() : null;
  const digitalImageRatio = CONTACT_DIGITAL_IMAGE_RATIOS[frameSize] || CONTACT_DIGITAL_IMAGE_RATIOS["35mm"];
  const frameRatio = frameMetadata?.width && frameMetadata?.height ? frameMetadata.height / frameMetadata.width : digitalImageRatio;
  const cardRatio = CONTACT_FRAME_RATIOS[stock]?.[frameSize] || CONTACT_FRAME_RATIOS.C41["35mm"];
  const thumbHeight = Math.round(thumbWidth * frameRatio);
  const cardHeight = Math.round(thumbWidth * cardRatio);
  const labelHeight = options.labels ? Math.max(90, cardHeight - thumbHeight) : 0;
  const gap = Math.max(0, Number(options.gap) || 0);
  const margin = 36;
  const rows = Math.ceil(files.length / columns);
  const width = margin * 2 + columns * thumbWidth + (columns - 1) * gap;
  const height = margin * 2 + rows * (thumbHeight + labelHeight) + Math.max(0, rows - 1) * gap;
  const composites = [];

  for (let index = 0; index < files.length; index += 1) {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const left = margin + col * (thumbWidth + gap);
    const top = margin + row * (thumbHeight + labelHeight + gap);
    if (framePath && frameMetadata?.width && frameMetadata?.height) {
      const insets = CONTACT_FRAME_INSETS[frameSize] || FRAME_INSETS;
      const imageLeft = Math.round(left + thumbWidth * insets.left);
      const imageTop = Math.round(top + thumbHeight * insets.top);
      const imageWidth = Math.round(thumbWidth * (1 - insets.left - insets.right));
      const imageHeight = Math.round(thumbHeight * (1 - insets.top - insets.bottom));
      const imageBuffer = await sharp(files[index], { failOn: "none", limitInputPixels: false })
        .rotate()
        .resize(imageWidth, imageHeight, { fit: "cover", position: "center" })
        .png()
        .toBuffer();
      const frameBuffer = await sharp(framePath).resize(thumbWidth, thumbHeight, { fit: "fill" }).png().toBuffer();
      composites.push({ input: imageBuffer, left: imageLeft, top: imageTop });
      composites.push({ input: frameBuffer, left, top });
    } else {
      const imageBuffer = await sharp(files[index], { failOn: "none", limitInputPixels: false })
        .rotate()
        .resize(thumbWidth, thumbHeight, { fit: "cover", position: "center" })
        .png()
        .toBuffer();
      composites.push({ input: imageBuffer, left, top });
    }
    if (options.labels) {
      let svg = "";
      if (framePath) {
        svg = await captionSvg(files[index], thumbWidth, labelHeight, theme);
      } else {
        svg = await captionSvg(files[index], thumbWidth, labelHeight, theme);
      }
      composites.push({ input: Buffer.from(svg), left, top: top + thumbHeight });
    }
  }

  await sharp({ create: { width, height, channels: 4, background } }).composite(composites).png().toFile(outputPath);
}

async function makeContactSheetPdf(pngPath, pdfPath) {
  const metadata = await sharp(pngPath).metadata();
  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [metadata.width, metadata.height], margin: 0 });
    const stream = fsSync.createWriteStream(pdfPath);
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.pipe(stream);
    doc.image(pngPath, 0, 0, { width: metadata.width, height: metadata.height });
    doc.end();
  });
}

function categoryForFile(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (IMAGE_EXTENSIONS.has(extension)) return "images";
  if (FONT_EXTENSIONS.has(extension)) return "fonts";
  if (DOC_EXTENSIONS.has(extension)) return "docs";
  return "assets";
}

async function copyIntoPack(files, packDir) {
  for (const filePath of files) {
    const category = categoryForFile(filePath);
    const targetDir = path.join(packDir, category);
    await fs.mkdir(targetDir, { recursive: true });
    const parsed = path.parse(filePath);
    const target = await uniquePath(targetDir, parsed.name, parsed.ext);
    await fs.copyFile(filePath, target);
  }
}

async function zipDirectory(sourceDir, outputPath) {
  await new Promise((resolve, reject) => {
    const output = fsSync.createWriteStream(outputPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", resolve);
    archive.on("error", reject);
    archive.pipe(output);
    archive.directory(sourceDir, path.basename(sourceDir));
    archive.finalize();
  });
}

function metadataArgs(fields) {
  const args = ["-overwrite_original"];
  const camera = fields.camera || "";
  const lens = fields.lens || "";
  const aperture = fields.aperture || "";
  const exposure = fields.exposure || "";
  const iso = fields.iso || "";
  const film = fields.film || "";
  const notes = fields.notes || "";

  if (camera) {
    args.push(`-Make=${camera.split(" ")[0] || camera}`);
    args.push(`-Model=${camera}`);
  }
  if (lens) args.push(`-LensModel=${lens}`);
  if (aperture) args.push(`-FNumber=${String(aperture).replace(/^f\/?/i, "")}`);
  if (exposure) args.push(`-ExposureTime=${exposure}`);
  if (iso) args.push(`-ISO=${String(iso).replace(/^ISO\\s*/i, "")}`);

  const description = [film ? `Film: ${film}` : "", notes].filter(Boolean).join(" | ");
  if (description) {
    args.push(`-UserComment=${description}`);
    args.push(`-XMP-dc:Description=${description}`);
  }
  if (film) args.push(`-IPTC:Keywords+=${film}`);
  return args;
}

ipcMain.handle("select-files", async (_event, options = {}) => {
  const extensions =
    options.kind === "fonts"
      ? [...FONT_EXTENSIONS]
      : options.kind === "images"
        ? [...IMAGE_EXTENSIONS]
        : options.kind === "svg"
          ? [...SVG_EXTENSIONS]
          : options.kind === "art"
          ? [...IMAGE_EXTENSIONS, ...SVG_EXTENSIONS]
          : options.kind === "photos"
          ? [...PHOTO_EXTENSIONS]
          : options.kind === "json"
            ? [...JSON_EXTENSIONS]
            : [...IMAGE_EXTENSIONS, ...SVG_EXTENSIONS, ...FONT_EXTENSIONS, ...JSON_EXTENSIONS, ...DOC_EXTENSIONS];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: options.title || "Choose files",
    properties: ["openFile", "openDirectory", "multiSelections"],
    filters: [{ name: "Supported files", extensions: extensions.map((extension) => extension.replace(".", "")) }, { name: "All files", extensions: ["*"] }]
  });
  return result.canceled ? [] : expandPaths(result.filePaths, options.kind || "all");
});

ipcMain.handle("expand-paths", async (_event, payload) => expandPaths(payload.paths || [], payload.kind || "all"));

ipcMain.handle("select-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, { title: "Choose output folder", properties: ["openDirectory", "createDirectory"] });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("get-default-output", async () => defaultOutputFolder());

ipcMain.handle("reveal-path", async (_event, filePath) => {
  if (!filePath) return false;
  if (await exists(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  await shell.openPath(path.dirname(filePath));
  return false;
});

ipcMain.handle("open-folder", async (_event, folderPath) => {
  if (!folderPath) return false;
  await fs.mkdir(folderPath, { recursive: true });
  await shell.openPath(folderPath);
  return true;
});

ipcMain.handle("process-images", async (_event, payload) => {
  const files = (payload.files || []).filter(isImage);
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  const options = payload.options || {};
  await fs.mkdir(outputDir, { recursive: true });
  const results = [];
  for (const filePath of files) {
    try {
      if (IMAGE_PRESETS[options.preset]) {
        results.push(...(await processImagePreset(filePath, outputDir, options)));
      } else {
        results.push(await processImageFile(filePath, outputDir, options));
      }
    } catch (error) {
      results.push({ inputPath: filePath, ok: false, error: error.message || "Image export failed" });
    }
  }
  return { outputDir, results };
});

ipcMain.handle("inspect-images", async (_event, payload) => {
  const results = [];
  for (const filePath of (payload.files || []).filter(isImage)) {
    try {
      results.push(await getImageInspection(filePath));
    } catch (error) {
      results.push({ path: filePath, name: path.basename(filePath), error: error.message || "Could not inspect image" });
    }
  }
  return results;
});

ipcMain.handle("file-info", async (_event, payload) => {
  const results = [];
  for (const filePath of payload.files || []) {
    try {
      results.push(await getFileInfo(filePath));
    } catch (error) {
      results.push({ path: filePath, name: path.basename(filePath), error: error.message || "Could not read file" });
    }
  }
  return results;
});

ipcMain.handle("extract-palette", async (_event, payload) => {
  const filePath = (payload.files || []).find(isImage);
  if (!filePath) return { colors: [], error: "Choose an image first." };
  try {
    return { filePath, colors: await extractPalette(filePath, Number(payload.count) || 8) };
  } catch (error) {
    return { filePath, colors: [], error: error.message || "Could not extract palette" };
  }
});

ipcMain.handle("preview-rename", async (_event, payload) => renameTargets(payload.files || [], payload.options || {}));

ipcMain.handle("apply-rename", async (_event, payload) => {
  const preview = renameTargets(payload.files || [], payload.options || {});
  const results = [];
  for (const item of preview) {
    try {
      const target = await uniquePath(path.dirname(item.outputPath), path.parse(item.outputPath).name, path.extname(item.outputPath));
      await fs.rename(item.inputPath, target);
      results.push({ ...item, outputPath: target, to: path.basename(target), ok: true });
    } catch (error) {
      results.push({ ...item, ok: false, error: error.message || "Rename failed" });
    }
  }
  return results;
});

ipcMain.handle("inspect-fonts", async (_event, payload) => {
  const results = [];
  for (const filePath of (payload.files || []).filter(isFont)) {
    try {
      results.push(await inspectFont(filePath));
    } catch (error) {
      results.push({ path: filePath, name: path.basename(filePath), error: error.message || "Could not inspect font" });
    }
  }
  return results;
});

ipcMain.handle("convert-fonts", async (_event, payload) => {
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  await fs.mkdir(outputDir, { recursive: true });
  const results = [];
  for (const filePath of (payload.files || []).filter((filePath) => CONVERTIBLE_FONT_EXTENSIONS.has(path.extname(filePath).toLowerCase()))) {
    try {
      results.push(await convertFontFile(filePath, outputDir, payload.options || {}));
    } catch (error) {
      results.push({ inputPath: filePath, ok: false, error: error.message || "Font conversion failed" });
    }
  }
  return { outputDir, results };
});

ipcMain.handle("create-contact-sheet", async (_event, payload) => {
  const files = (payload.files || []).filter(isImage);
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  await fs.mkdir(outputDir, { recursive: true });
  const baseName = sanitizeSegment(payload.name || "contact-sheet");
  const requestedFormat = payload.options?.format || "png";
  const rasterExtension = requestedFormat === "jpg" ? ".jpg" : ".png";
  const pngPath = await uniquePath(outputDir, baseName, ".png");
  await makeContactSheetPng(files, pngPath, payload.options || {});
  if (payload.options?.format === "pdf") {
    const pdfPath = pngPath.replace(/\.png$/i, ".pdf");
    await makeContactSheetPdf(pngPath, pdfPath);
    if (!payload.options.keepPng) await fs.rm(pngPath, { force: true });
    return { ok: true, outputPath: pdfPath };
  }
  if (requestedFormat === "jpg") {
    const jpgPath = await uniquePath(outputDir, baseName, rasterExtension);
    await sharp(pngPath).flatten({ background: payload.options?.background === "light" ? "#f7f7f5" : "#141414" }).jpeg({ quality: 92 }).toFile(jpgPath);
    await fs.rm(pngPath, { force: true });
    return { ok: true, outputPath: jpgPath };
  }
  return { ok: true, outputPath: pngPath };
});

ipcMain.handle("contact-frame-preview", async (_event, payload) => contactFramePreview(payload?.options || {}));

ipcMain.handle("create-handoff-pack", async (_event, payload) => {
  const files = payload.files || [];
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  await fs.mkdir(outputDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const name = sanitizeSegment(payload.name || `ReproKit-Handoff-${stamp}`);
  const packDir = await uniquePath(outputDir, name, "");
  await fs.mkdir(packDir, { recursive: true });
  await Promise.all(["images", "fonts", "docs", "assets"].map((folder) => fs.mkdir(path.join(packDir, folder), { recursive: true })));
  await copyIntoPack(files, packDir);
  const readme = `# ${name}\n\nPrepared with ReproKit on ${new Date().toLocaleString()}.\n\n## Folders\n\n- images: raster exports and photography\n- fonts: type files\n- docs: notes, PDFs, and copy documents\n- assets: everything else\n\n## Files\n\n${files.map((filePath) => `- ${path.basename(filePath)}`).join("\n")}\n`;
  await fs.writeFile(path.join(packDir, "README.md"), readme);
  const zipPath = await uniquePath(outputDir, name, ".zip");
  await zipDirectory(packDir, zipPath);
  return { ok: true, outputPath: zipPath, folderPath: packDir };
});

// Studio Toolbox effects (Photocopy Hell, Halftone, Paper this, Dither, Duotone).
// Each one runs in a worker thread; if a worker cannot start, it runs here instead.
function runEffectJob(job) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(path.join(__dirname, "effects-worker.js"), { workerData: job });
    } catch {
      EFFECTS[job.effect].run(job.filePath, job.outputPath, job.options).then(resolve, reject);
      return;
    }
    worker.once("message", (message) => (message.ok ? resolve(message.result) : reject(new Error(message.error))));
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(`Effect stopped (code ${code})`));
    });
  });
}

ipcMain.handle("apply-effect", async (_event, payload) => {
  const effect = EFFECTS[payload.effect];
  if (!effect) return { results: [], error: "Unknown effect" };
  const files = (payload.files || []).filter((filePath) => isImage(filePath) || isSvg(filePath));
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  const options = payload.options || {};
  await fs.mkdir(outputDir, { recursive: true });
  const results = [];
  for (const filePath of files) {
    const started = Date.now();
    try {
      const baseName = `${path.parse(filePath).name}-${effect.suffix}`;
      const target = await uniquePath(outputDir, baseName, effect.photo ? PHOTO_EXT[photoFormat(filePath)] : ".png");
      const outputPath = effect.base ? target.replace(/\.png$/, "") : target;
      const result = await runEffectJob({ effect: payload.effect, filePath, outputPath, options });
      const outputs = result.outputs || [result.outputPath];
      const after = (await Promise.all(outputs.map((file) => fs.stat(file).then((st) => st.size, () => 0)))).reduce((a, b) => a + b, 0);
      results.push({ inputPath: filePath, ok: true, outputPath: result.outputPath, outputs, width: result.width, height: result.height, after, ms: Date.now() - started });
    } catch (error) {
      results.push({ inputPath: filePath, ok: false, error: error.message || "Effect failed" });
    }
  }
  return { outputDir, results };
});

// Photocopy Hell live preview: the greyscale source at the copier's resolution.
// The renderer runs the same engine on it, so the preview matches the export.
ipcMain.handle("copy-source", async (_event, payload) => {
  const filePath = payload?.file;
  if (!filePath || !(isImage(filePath) || isSvg(filePath))) return null;
  try {
    return await loadCopySource(filePath, payload.resolution);
  } catch (error) {
    return { error: error.message || "Could not read image" };
  }
});

// Darkroom Retouch editor (ported from Director): its own session, jobs and image services.
darkroom.register(ipcMain, { app, dialog, shell, BrowserWindow, effect: (effect, filePath, outputPath, options) => runEffectJob({ effect, filePath, outputPath, options }) });

// Dev › Markdown: open, save, copy/paste and an AI writer (ChatGPT or Venice, via the Darkroom services).
markdown.register(ipcMain, { dialog, clipboard, BrowserWindow, writers: darkroom.textWriters, write: darkroom.writeText });

// Dev tools: Icon maker and SVG cleaner.
ipcMain.handle("make-icons", async (_event, payload) => {
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  await fs.mkdir(outputDir, { recursive: true });
  const results = [];
  for (const filePath of (payload.files || []).filter((file) => isImage(file) || isSvg(file))) {
    const started = Date.now();
    try {
      const folder = await uniquePath(outputDir, `${path.parse(filePath).name}-icons`, "");
      const result = await devtools.makeIcons(filePath, folder, payload.options || {});
      results.push({ inputPath: filePath, ok: true, outputPath: folder, count: result.outputs.length, preview: `data:image/png;base64,${result.preview.toString("base64")}`, ms: Date.now() - started });
    } catch (error) {
      results.push({ inputPath: filePath, ok: false, error: error.message || "Could not make icons" });
    }
  }
  return { outputDir, results };
});

ipcMain.handle("clean-svg", async (_event, payload) => {
  const outputDir = payload.outputDir || (await defaultOutputFolder());
  await fs.mkdir(outputDir, { recursive: true });
  const results = [];
  for (const filePath of (payload.files || []).filter(isSvg)) {
    try {
      const outputPath = await uniquePath(outputDir, `${path.parse(filePath).name}.min`, ".svg");
      const result = await devtools.cleanSvg(filePath, outputPath, payload.options || {});
      results.push({ inputPath: filePath, ok: true, outputPath, before: result.before, after: result.after, svg: result.svg });
    } catch (error) {
      results.push({ inputPath: filePath, ok: false, error: error.message || "Could not clean SVG" });
    }
  }
  return { outputDir, results };
});

ipcMain.handle("write-metadata", async (_event, payload) => {
  const files = (payload.files || []).filter(isImage);
  const args = metadataArgs(payload.fields || {});
  if (args.length === 1) {
    return { ok: false, results: [], error: "Fill at least one metadata field first." };
  }

  const status = await washer.detectExifTool();
  if (!status.found) {
    return { ok: false, results: [], error: "ExifTool is not available on this Mac. Install it with: brew install exiftool" };
  }
  const results = [];
  for (const filePath of files) {
    try {
      await execFilePromise(status.path, [...args, filePath]);
      results.push({ inputPath: filePath, ok: true });
    } catch (error) {
      results.push({
        inputPath: filePath,
        ok: false,
        error: error.message.includes("ENOENT") ? "ExifTool is not available on this Mac." : error.message
      });
    }
  }

  return { ok: results.every((result) => result.ok), results };
});

ipcMain.handle("exiftool-status", async (_event, payload) => washer.detectExifTool({ refresh: Boolean(payload?.refresh) }));

ipcMain.handle("locate-exiftool", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Locate exiftool",
    defaultPath: "/usr/local/bin",
    properties: ["openFile", "showHiddenFiles", "treatPackageAsDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return washer.detectExifTool();
  return washer.useExifToolAt(result.filePaths[0]);
});

ipcMain.handle("washer-inspect", async (_event, payload) => {
  const results = [];
  for (const filePath of payload?.files || []) results.push(await washer.inspect(filePath));
  return results;
});

ipcMain.handle("washer-wash", async (_event, payload) => washer.wash(payload?.file, payload?.options || {}));

ipcMain.handle("copy-text", async (_event, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});

const thumbnailCache = new Map();

ipcMain.handle("thumbnail", async (_event, payload) => {
  const filePath = payload?.file;
  const size = Math.max(32, Math.min(800, Number(payload?.size) || 96));
  if (!filePath || !isImage(filePath)) return "";
  const key = `${filePath}@${size}`;
  if (thumbnailCache.has(key)) return thumbnailCache.get(key);
  try {
    const buffer = await sharp(filePath, { failOn: "none", limitInputPixels: false })
      .rotate()
      .resize(size, size, { fit: size > 200 ? "inside" : "cover", withoutEnlargement: false })
      .jpeg({ quality: 76 })
      .toBuffer();
    const uri = `data:image/jpeg;base64,${buffer.toString("base64")}`;
    if (thumbnailCache.size > 400) thumbnailCache.clear();
    thumbnailCache.set(key, uri);
    return uri;
  } catch {
    return "";
  }
});
