// Washer: inspect hidden image metadata with ExifTool, then write a clean
// copy beside the original without re-encoding pixels. Ported from the
// standalone Washer app (SwiftUI) into ReproKit 2.0.

const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const WASHER_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif", ".tif", ".tiff", ".webp"]);
const EXIFTOOL_PATHS = ["/opt/homebrew/bin/exiftool", "/usr/local/bin/exiftool", "/usr/bin/exiftool"];

// Same patterns as Washer's looksLikeCode().
const CODE_PATTERNS = ["javascript:", "<script", "<?php", "powershell", "cmd.exe", "os.system", "eval(", "base64", "prompt injection", "ignore previous", "#!/bin/"];

// Groups that describe the file on disk or are derived by ExifTool, not
// metadata carried inside the image.
const SKIP_GROUPS = new Set(["ExifTool", "System", "File", "Composite", "QuickTime", "Meta", "RIFF"]);

// Tags that are part of the image structure. ExifTool keeps or rewrites these
// on a wash, so they are neither "found" nor "removed".
const STRUCTURAL_TAGS = new Set([
  "ImageWidth", "ImageHeight", "BitDepth", "ColorType", "Compression", "Filter", "Interlace",
  "BitsPerSample", "PhotometricInterpretation", "StripOffsets", "SamplesPerPixel", "RowsPerStrip",
  "StripByteCounts", "PlanarConfiguration", "XResolution", "YResolution", "ResolutionUnit",
  "YCbCrPositioning", "YCbCrSubSampling", "TileWidth", "TileLength", "TileOffsets", "TileByteCounts",
  "SubfileType", "ExtraSamples", "SampleFormat"
]);

const CAMERA_GROUPS = new Set(["IFD0", "IFD1", "ExifIFD", "SubIFD", "InteropIFD", "MakerNotes"]);
const MAKER_PATTERN = /^(MakerNotes|Nikon|Canon|Sony|Fujifilm|FujiFilm|Olympus|Panasonic|Pentax|Apple|Samsung|Leica|Ricoh|Sigma|Minolta|Kodak|DJI|Google|Hasselblad|Phase)/i;

let settingsFile = "";
let cachedStatus = null;

function init(userDataDir) {
  settingsFile = path.join(userDataDir, "washer.json");
}

function readSettings() {
  try {
    return JSON.parse(fsSync.readFileSync(settingsFile, "utf8"));
  } catch {
    return {};
  }
}

function writeSettings(next) {
  try {
    fsSync.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fsSync.writeFileSync(settingsFile, JSON.stringify({ ...readSettings(), ...next }, null, 2));
  } catch {
    // Settings are a convenience; failing to save one must not break washing.
  }
}

function run(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, stdout: String(stdout || ""), stderr: String(stderr || ""), error });
    });
  });
}

function isExecutable(filePath) {
  try {
    fsSync.accessSync(filePath, fsSync.constants.X_OK);
    return fsSync.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

async function versionOf(toolPath) {
  const result = await run(toolPath, ["-ver"]);
  const version = result.stdout.trim();
  return result.code === 0 && /^\d/.test(version) ? version : "";
}

async function detectExifTool({ refresh = false } = {}) {
  if (cachedStatus && !refresh) return cachedStatus;
  const custom = readSettings().exiftoolPath;
  const candidates = [custom, ...EXIFTOOL_PATHS].filter(Boolean);
  for (const candidate of candidates) {
    if (!isExecutable(candidate)) continue;
    const version = await versionOf(candidate);
    if (version) {
      cachedStatus = { found: true, path: candidate, dir: path.dirname(candidate), version, looked: EXIFTOOL_PATHS.map(path.dirname) };
      return cachedStatus;
    }
  }
  cachedStatus = { found: false, path: "", dir: "", version: "", looked: EXIFTOOL_PATHS.map(path.dirname) };
  return cachedStatus;
}

async function useExifToolAt(toolPath) {
  if (!toolPath || !isExecutable(toolPath)) return { found: false, error: "That file is not an executable ExifTool." };
  const version = await versionOf(toolPath);
  if (!version) return { found: false, error: "That file did not answer like ExifTool." };
  writeSettings({ exiftoolPath: toolPath });
  return detectExifTool({ refresh: true });
}

async function exiftoolPath() {
  const status = await detectExifTool();
  if (!status.found) throw new Error("ExifTool is not installed. Install it with Homebrew: brew install exiftool");
  return status.path;
}

function looksLikeCode(value) {
  const lower = String(value || "").toLowerCase();
  return CODE_PATTERNS.some((pattern) => lower.includes(pattern));
}

function displayValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function isLocationTag(group, tag) {
  return group === "GPS" || /^GPS/.test(tag) || /^(Location|City|Country|Sub-location|Province-State)/i.test(tag);
}

function isCameraTag(group) {
  return CAMERA_GROUPS.has(group) || MAKER_PATTERN.test(group);
}

// Turn ExifTool's -G1 JSON into a flat list of findings. ICC profile groups
// collapse into one entry: the profile is one thing to keep or remove.
function findingsFromJson(record) {
  const findings = [];
  let icc = null;
  for (const [key, raw] of Object.entries(record || {})) {
    if (key === "SourceFile") continue;
    const split = key.indexOf(":");
    const group = split > 0 ? key.slice(0, split) : "Other";
    const tag = split > 0 ? key.slice(split + 1) : key;
    if (SKIP_GROUPS.has(group) || STRUCTURAL_TAGS.has(tag)) continue;
    const value = displayValue(raw);
    if (!value) continue;
    if (/^ICC/i.test(group)) {
      if (!icc) icc = { group: "ICC_Profile", tag: "ICC_Profile", value: "", flagged: false, location: false, camera: false };
      if (tag === "ProfileDescription") icc.value = value;
      if (looksLikeCode(value)) icc.flagged = true;
      continue;
    }
    findings.push({
      group,
      tag,
      value: value.length > 600 ? `${value.slice(0, 600)}…` : value,
      flagged: looksLikeCode(value) || looksLikeCode(tag),
      location: isLocationTag(group, tag),
      camera: isCameraTag(group)
    });
  }
  if (icc) {
    icc.value = icc.value || "Embedded colour profile";
    findings.push(icc);
  }
  findings.sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.group.localeCompare(b.group) || a.tag.localeCompare(b.tag));
  return findings;
}

function groupCounts(findings) {
  const counts = {};
  for (const item of findings) counts[item.group] = (counts[item.group] || 0) + 1;
  return counts;
}

async function readFindings(filePath) {
  const tool = await exiftoolPath();
  const result = await run(tool, ["-json", "-G1", "-a", "-u", "-s", filePath]);
  if (result.code !== 0 && !result.stdout.trim().startsWith("[")) {
    throw new Error((result.stderr || result.stdout).trim() || "ExifTool could not read this image.");
  }
  let parsed = [];
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    throw new Error("ExifTool returned unreadable output for this image.");
  }
  return findingsFromJson(parsed[0] || {});
}

async function inspect(filePath) {
  if (!WASHER_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
    return { path: filePath, ok: false, error: "Washer supports JPEG, PNG, HEIC, TIFF and WebP images." };
  }
  try {
    const [findings, stat] = await Promise.all([readFindings(filePath), fs.stat(filePath)]);
    return {
      path: filePath,
      ok: true,
      size: stat.size,
      findings,
      total: findings.length,
      groups: groupCounts(findings),
      flagged: findings.filter((item) => item.flagged).length,
      location: findings.filter((item) => item.location).length,
      camera: findings.filter((item) => item.camera).length
    };
  } catch (error) {
    return { path: filePath, ok: false, error: error.message || "Could not scan this image." };
  }
}

function washArgs(keep) {
  const args = ["-all="];
  if (keep.icc) args.push("--icc_profile:all");
  const copy = [];
  if (keep.orientation) copy.push("-Orientation");
  if (keep.copyright) copy.push("-Copyright", "-Artist", "-XMP-dc:Creator", "-XMP-dc:Rights", "-IPTC:By-line", "-IPTC:CopyrightNotice");
  if (copy.length) args.push("-tagsfromfile", "@", ...copy);
  return args;
}

function cleanSuffix(value) {
  return String(value ?? "-washed").replace(/[\\/:*?"<>|]/g, "").trim();
}

async function wash(filePath, options = {}) {
  const started = Date.now();
  const keep = { icc: options.keep?.icc !== false, orientation: options.keep?.orientation !== false, copyright: Boolean(options.keep?.copyright) };
  try {
    const tool = await exiftoolPath();
    const parsed = path.parse(filePath);
    const suffix = cleanSuffix(options.suffix);
    const dir = options.outputDir || parsed.dir;
    if (!suffix && path.resolve(dir) === path.resolve(parsed.dir)) {
      throw new Error("Add a copy suffix, or choose another folder, so the original is never overwritten.");
    }
    await fs.mkdir(dir, { recursive: true });
    const outputPath = path.join(dir, `${parsed.name}${suffix}${parsed.ext}`);
    if (path.resolve(outputPath) === path.resolve(filePath)) throw new Error("The washed copy would replace the original.");

    const before = await readFindings(filePath);
    // Replace an earlier washed copy, as Washer did. Never touches the original.
    await fs.rm(outputPath, { force: true });
    const result = await run(tool, [...washArgs(keep), "-o", outputPath, filePath]);
    if (result.code !== 0 || !fsSync.existsSync(outputPath)) {
      throw new Error((result.stderr || result.stdout).trim() || "ExifTool could not wash this image.");
    }
    const after = await readFindings(outputPath);
    const [inStat, outStat] = await Promise.all([fs.stat(filePath), fs.stat(outputPath)]);
    return {
      path: filePath,
      ok: true,
      outputPath,
      keep,
      before: { total: before.length, groups: groupCounts(before), flagged: before.filter((i) => i.flagged).length, location: before.filter((i) => i.location).length, flaggedGroups: groupCounts(before.filter((i) => i.flagged)) },
      after: { total: after.length, groups: groupCounts(after), flagged: after.filter((i) => i.flagged).length, kept: after.map((i) => ({ group: i.group, tag: i.tag, value: i.value })) },
      beforeSize: inStat.size,
      afterSize: outStat.size,
      ms: Date.now() - started
    };
  } catch (error) {
    return { path: filePath, ok: false, error: error.message || "Wash failed.", ms: Date.now() - started };
  }
}

module.exports = { init, detectExifTool, useExifToolAt, exiftoolPath, inspect, wash, WASHER_EXTENSIONS };
