/* Darkroom picture handling (Director did this with macOS sips; ReproKit uses sharp, and sips only
   to open raw and HEIC files, which sharp cannot read).
   - A fix comes back at exactly the source's pixel size, in the source's format and colour profile:
     raw and TIFF sources become a 16-bit TIFF (ZIP compressed), JPEG stays JPEG (quality 95), PNG stays PNG.
   - Image services see and return sRGB; their answer is converted back into the source's profile.
   - Pictures are turned upright on the way in, so a portrait shot never comes back on its side. */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const sharp = require("sharp");
const { ServiceError } = require("./services");

const run = promisify(execFile);
const OPEN = { unlimited: true, limitInputPixels: false };
const RAW = /\.(nef|nrw|cr2|cr3|crw|arw|srf|sr2|raf|orf|rw2|pef|dng|3fr|iiq|erf|mos|mrw|x3f|srw|rwl)$/i;
const MAC_ONLY = /\.(heic|heif)$/i;
const BROWSER_SHOWABLE = /\.(jpe?g|png|webp|gif|avif)$/i;
const EDITABLE = /\.(jpe?g|png|tiff?|webp|heic|heif|avif|nef|nrw|cr2|cr3|crw|arw|srf|sr2|raf|orf|rw2|pef|dng|3fr|iiq|erf|mos|mrw|x3f|srw|rwl)$/i;

/** 'tiff16' for raw and TIFF sources, otherwise the source's own kind. */
function houseFormat(sourcePath) {
  const ext = path.extname(sourcePath).toLowerCase();
  if (RAW.test(ext) || ext === ".tif" || ext === ".tiff") return "tiff16";
  if ([".jpg", ".jpeg", ".heic", ".heif"].includes(ext)) return "jpeg";
  if (ext === ".png") return "png";
  if (ext === ".webp" || ext === ".avif") return "jpeg";
  return "tiff16";
}

const EXT = { tiff16: ".tif", jpeg: ".jpg", png: ".png" };

// Raw and HEIC files are opened once with macOS sips into a 16-bit TIFF in the session folder.
const decoded = new Map();
async function decode(filePath, cacheDir) {
  if (!RAW.test(filePath) && !MAC_ONLY.test(filePath)) return filePath;
  if (process.platform !== "darwin") throw new ServiceError("NEEDS_MAC", `${path.basename(filePath)}: raw and HEIC files open with macOS.`, 400);
  if (decoded.has(filePath) && fs.existsSync(decoded.get(filePath))) return decoded.get(filePath);
  await fsp.mkdir(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${crypto.createHash("sha1").update(filePath).digest("hex").slice(0, 12)}-decoded.tif`);
  await run("/usr/bin/sips", ["-s", "format", "tiff", filePath, "--out", out], { timeout: 240000 });
  decoded.set(filePath, out);
  return out;
}

/** The size as you see it (upright). */
async function pixelSize(file) {
  const m = await sharp(file, OPEN).metadata();
  if (!m.width || !m.height) throw new Error(`could not read the size of ${path.basename(file)}`);
  return m.orientation >= 5 && m.orientation <= 8 ? { width: m.height, height: m.width } : { width: m.width, height: m.height };
}

const sizeLabel = ({ width, height }) => `${width}×${height}`;

async function iccFile(file, dir) {
  const { icc } = await sharp(file, OPEN).metadata();
  if (!icc) return null;
  const out = path.join(dir, "source.icc");
  await fsp.writeFile(out, icc);
  return out;
}

async function densityOf(file) {
  try {
    const { density } = await sharp(file, OPEN).metadata();
    return density > 1 ? density : 300;
  } catch {
    return 300;
  }
}

// The copy an image service sees: upright, sRGB, JPEG 95, at most `longest` px.
async function serviceCopy(file, longest) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-retouch-"));
  const out = path.join(dir, "in.jpg");
  const info = await sharp(file, OPEN).rotate().resize(longest, longest, { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").jpeg({ quality: 95 }).toFile(out);
  return { file: out, bytes: await fsp.readFile(out), width: info.width, height: info.height, cleanup: () => fsp.rm(dir, { recursive: true, force: true }) };
}

function encode(pipeline, format) {
  if (format === "tiff16") return pipeline.toColourspace("rgb16").tiff({ compression: "deflate", predictor: "horizontal" });
  if (format === "png") return pipeline.png({ compressionLevel: 6 });
  return pipeline.jpeg({ quality: 95, chromaSubsampling: "4:4:4" });
}

/**
 * input: { bytes } (a service's picture, sRGB) or { file } (a local file, kept in its own colour).
 * source: the picture it was made from (decoded); format: the house format of the original.
 * fit: 'match' (exactly the source's size: scaled to cover and cropped from the centre, never
 * stretched) | 'longest' (a set long side) | 'none'. dpi defaults to the source's.
 */
async function finishPicture({ bytes, file, source, format, fit = "match", longest, dpi, scale = 1 }) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-finish-"));
  try {
    const got = await pixelSize(bytes || file);
    let pipe = sharp(bytes || file, OPEN).rotate();
    if (fit === "match") {
      const target = await pixelSize(source);
      pipe = pipe.resize(Math.round(target.width * scale), Math.round(target.height * scale), { fit: "cover", position: "centre", kernel: "lanczos3" });
    } else if (fit === "longest") {
      pipe = pipe.resize(longest, longest, { fit: "inside", kernel: "lanczos3" });
    }
    // Density first: withMetadata after withIccProfile would undo the colour conversion.
    pipe = pipe.withMetadata({ density: dpi || (await densityOf(source)) });
    if (bytes) {
      const icc = await iccFile(source, dir);
      if (icc) pipe = pipe.withIccProfile(icc);
    } else {
      pipe = pipe.keepIccProfile();
    }
    const out = await encode(pipe, format).toBuffer({ resolveWithObject: true });
    return { bytes: out.data, ext: EXT[format], serviceSize: bytes ? sizeLabel(got) : "", savedSize: sizeLabel({ width: out.info.width, height: out.info.height }) };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

/** 16-bit samples in the source's own colour (no conversion) and its profile, upright. */
async function read16(file) {
  const meta = await sharp(file, OPEN).metadata();
  const { data, info } = await sharp(file, OPEN).rotate().removeAlpha().keepIccProfile().toColourspace("rgb16").raw({ depth: "ushort" }).toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data16: new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2), icc: meta.icc || null, dpi: meta.density > 1 ? meta.density : 300 };
}

/** A 16-bit RGB TIFF, ZIP compressed with a horizontal predictor, the profile embedded as it is (from Director). */
function writeTiff16({ w, h, data16, icc, dpi = 300 }) {
  const spp = 3;
  const rowBytes = w * spp * 2;
  const rowsPerStrip = Math.max(1, Math.floor((1 << 20) / rowBytes));
  const strips = [];
  const row = Buffer.alloc(rowBytes);
  for (let y0 = 0; y0 < h; y0 += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip, h - y0);
    const raw = Buffer.alloc(rows * rowBytes);
    for (let r = 0; r < rows; r += 1) {
      const src = (y0 + r) * w * spp;
      for (let i = w * spp - 1; i >= 0; i -= 1) {
        const v = data16[src + i];
        row.writeUInt16LE(i >= spp ? (v - data16[src + i - spp]) & 0xffff : v, i * 2);
      }
      row.copy(raw, r * rowBytes);
    }
    strips.push(zlib.deflateSync(raw, { level: 6 }));
  }
  const SIZE = { 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
  const entries = [];
  const extra = [];
  let cursor = 8 + strips.reduce((a, s) => a + s.length, 0);
  const pad = () => {
    if (cursor % 2) {
      extra.push(Buffer.alloc(1));
      cursor += 1;
    }
  };
  const block = (b) => {
    pad();
    const at = cursor;
    extra.push(b);
    cursor += b.length;
    return at;
  };
  const shorts = (vals) => {
    const b = Buffer.alloc(vals.length * 2);
    vals.forEach((v, i) => b.writeUInt16LE(v, i * 2));
    return b;
  };
  const longs = (vals) => {
    const b = Buffer.alloc(vals.length * 4);
    vals.forEach((v, i) => b.writeUInt32LE(v, i * 4));
    return b;
  };
  let off = 8;
  const stripOffsets = strips.map((s) => {
    const o = off;
    off += s.length;
    return o;
  });
  const add = (tag, type, count, value) => entries.push({ tag, type, count, value });
  const inline = (tag, type, vals) => {
    if (SIZE[type] * vals.length <= 4) add(tag, type, vals.length, { inline: type === 3 ? shorts(vals) : longs(vals) });
    else add(tag, type, vals.length, { at: block(type === 3 ? shorts(vals) : longs(vals)) });
  };
  inline(256, 4, [w]);
  inline(257, 4, [h]);
  inline(258, 3, [16, 16, 16]);
  inline(259, 3, [8]);
  inline(262, 3, [2]);
  inline(273, 4, stripOffsets);
  inline(274, 3, [1]);
  inline(277, 3, [spp]);
  inline(278, 4, [rowsPerStrip]);
  inline(279, 4, strips.map((s) => s.length));
  add(282, 5, 1, { at: block(longs([Math.round(dpi * 100), 100])) });
  add(283, 5, 1, { at: block(longs([Math.round(dpi * 100), 100])) });
  inline(284, 3, [1]);
  inline(296, 3, [2]);
  const software = Buffer.from("ReproKit\0", "latin1");
  add(305, 2, software.length, { at: block(software) });
  inline(317, 3, [2]);
  if (icc) add(34675, 7, icc.length, { at: block(icc) });
  pad();
  const ifdAt = cursor;
  entries.sort((a, b) => a.tag - b.tag);
  const ifd = Buffer.alloc(2 + entries.length * 12 + 4);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach((e, i) => {
    const o = 2 + i * 12;
    ifd.writeUInt16LE(e.tag, o);
    ifd.writeUInt16LE(e.type, o + 2);
    ifd.writeUInt32LE(e.count, o + 4);
    if (e.value.inline) e.value.inline.copy(ifd, o + 8);
    else ifd.writeUInt32LE(e.value.at, o + 8);
  });
  const header = Buffer.alloc(8);
  header.write("II", 0, "latin1");
  header.writeUInt16LE(42, 2);
  header.writeUInt32LE(ifdAt, 4);
  return Buffer.concat([header, ...strips, ...extra, ifd]);
}

/** Writes 16-bit samples (in the source's colour) in the house format. */
async function write16({ w, h, data16, icc, dpi }, format) {
  const tiff = writeTiff16({ w, h, data16, icc, dpi });
  if (format === "tiff16") return { bytes: tiff, ext: ".tif" };
  const out = await encode(sharp(tiff, OPEN).keepIccProfile().withMetadata({ density: dpi }), format).toBuffer();
  return { bytes: out, ext: EXT[format] };
}

// What the window shows: JPEG, PNG and WebP as they are; anything else as a full-size JPEG.
async function viewOf(file, cacheDir) {
  if (BROWSER_SHOWABLE.test(file)) return file;
  await fsp.mkdir(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${crypto.createHash("sha1").update(file).digest("hex").slice(0, 12)}-view.jpg`);
  if (!fs.existsSync(out)) await sharp(file, OPEN).rotate().toColourspace("srgb").jpeg({ quality: 90 }).toFile(out);
  return out;
}

async function thumbOf(file, cacheDir) {
  await fsp.mkdir(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${crypto.createHash("sha1").update(file).digest("hex").slice(0, 12)}-thumb.jpg`);
  if (!fs.existsSync(out)) await sharp(file, OPEN).rotate().resize(320, 320, { fit: "inside" }).toColourspace("srgb").jpeg({ quality: 80 }).toFile(out);
  return out;
}

module.exports = { RAW, EDITABLE, OPEN, houseFormat, EXT, decode, pixelSize, sizeLabel, serviceCopy, finishPicture, read16, write16, writeTiff16, viewOf, thumbOf, densityOf };
