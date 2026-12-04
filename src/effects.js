/* Studio Toolbox print and image effects.
   Every effect reads one image (or SVG), works on raw pixels and writes a new file.
   Originals are never touched. */

const fs = require("node:fs/promises");
const sharp = require("sharp");

// ------------------------------------------------------------ shared helpers

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
}

// Seeded random so the same settings give the same result on every run.
function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1e9) / 1e9;
  };
}

// Load any image or SVG as flat RGB on white, capped to maxSide on the long edge.
async function loadRgb(filePath, maxSide = 3000, background = "#ffffff") {
  const isSvg = /\.svg$/i.test(filePath);
  let img = sharp(filePath, { unlimited: true, limitInputPixels: false, ...(isSvg ? { density: 300 } : {}) }).rotate();
  const meta = await img.metadata();
  const long = Math.max(meta.width || 1, meta.height || 1);
  if (long > maxSide) img = img.resize({ width: meta.width >= meta.height ? maxSide : null, height: meta.height > meta.width ? maxSide : null, fit: "inside" });
  const { data, info } = await img.flatten({ background }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function toLuma(rgb, width, height) {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 3) out[i] = (0.2126 * rgb[p] + 0.7152 * rgb[p + 1] + 0.0722 * rgb[p + 2]) / 255;
  return out;
}

// Separable box blur on a float plane (radius in pixels). Three passes ≈ gaussian.
function blurPlane(src, width, height, radius, passes = 3) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return src;
  let a = Float32Array.from(src);
  let b = new Float32Array(a.length);
  const size = 2 * r + 1;
  for (let pass = 0; pass < passes; pass += 1) {
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      let sum = 0;
      for (let x = -r; x <= r; x += 1) sum += a[row + clamp(x, 0, width - 1)];
      for (let x = 0; x < width; x += 1) {
        b[row + x] = sum / size;
        sum += a[row + Math.min(x + r + 1, width - 1)] - a[row + Math.max(x - r, 0)];
      }
    }
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let y = -r; y <= r; y += 1) sum += b[clamp(y, 0, height - 1) * width + x];
      for (let y = 0; y < height; y += 1) {
        a[y * width + x] = sum / size;
        sum += b[Math.min(y + r + 1, height - 1) * width + x] - b[Math.max(y - r, 0) * width + x];
      }
    }
  }
  return a;
}

function shiftPlane(src, width, height, dx, dy, fill = 0) {
  const out = new Float32Array(src.length).fill(fill);
  const ix = Math.round(dx);
  const iy = Math.round(dy);
  for (let y = 0; y < height; y += 1) {
    const sy = y - iy;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < width; x += 1) {
      const sx = x - ix;
      if (sx >= 0 && sx < width) out[y * width + x] = src[sy * width + sx];
    }
  }
  return out;
}

// Procedural paper: soft fibre noise around 1.0, multiplied into the result.
function paperTexture(width, height, amount, seed = 7) {
  const rand = rng(seed);
  const out = new Float32Array(width * height);
  if (amount <= 0) return out.fill(1);
  const coarse = new Float32Array(width * height);
  for (let i = 0; i < out.length; i += 1) coarse[i] = rand();
  const blotch = blurPlane(coarse, width, height, Math.max(2, Math.round(Math.min(width, height) / 160)), 2);
  const fibres = blurPlane(coarse.map(() => rand()), width, height, 1, 1);
  for (let i = 0; i < out.length; i += 1) {
    const v = (blotch[i] - 0.5) * 2.2 + (fibres[i] - 0.5) * 1.2;
    out[i] = 1 - amount * 0.12 * (0.5 + v);
  }
  return out;
}

function addGrain(plane, amount, seed = 3) {
  if (amount <= 0) return plane;
  const rand = rng(seed);
  for (let i = 0; i < plane.length; i += 1) plane[i] += (rand() - 0.5) * amount;
  return plane;
}

async function writeRgb(rgb, width, height, outputPath) {
  await sharp(Buffer.from(rgb), { raw: { width, height, channels: 3 } }).png({ compressionLevel: 9 }).toFile(outputPath);
  return outputPath;
}

function lumaToRgb(plane, width, height, tint = [255, 255, 255], ink = [0, 0, 0]) {
  const out = new Uint8ClampedArray(width * height * 3);
  for (let i = 0, p = 0; i < plane.length; i += 1, p += 3) {
    const v = clamp(plane[i]);
    out[p] = ink[0] + (tint[0] - ink[0]) * v;
    out[p + 1] = ink[1] + (tint[1] - ink[1]) * v;
    out[p + 2] = ink[2] + (tint[2] - ink[2]) * v;
  }
  return out;
}

// ------------------------------------------------------------ Photocopy Hell

const COPY_PAPERS = { white: [246, 244, 238], grey: [222, 222, 218], warm: [240, 230, 208], pink: [245, 214, 216], yellow: [246, 232, 160] };

async function photocopy(filePath, outputPath, options = {}) {
  const generations = clamp(Math.round(Number(options.generations) || 3), 1, 8);
  const contrast = clamp((Number(options.contrast) || 60) / 100);
  const toner = clamp((Number(options.toner) || 40) / 100);
  const skew = clamp(Number(options.skew) || 0, -6, 6);
  const paper = COPY_PAPERS[options.paper] || COPY_PAPERS.white;
  const { data, width, height } = await loadRgb(filePath, Number(options.maxSide) || 2400);
  const rand = rng(Number(options.seed) || 11);
  let plane = toLuma(data, width, height);
  const unit = Math.max(1, Math.min(width, height) / 900);

  for (let g = 0; g < generations; g += 1) {
    plane = blurPlane(plane, width, height, 0.6 * unit, 1);
    const steep = 2 + contrast * 10;
    const mid = 0.52 - 0.04 * g;
    for (let i = 0; i < plane.length; i += 1) plane[i] = 1 / (1 + Math.exp(-steep * (plane[i] - mid)));
    addGrain(plane, 0.05 + toner * 0.12, 17 + g);
    // copier drift: each pass shifts a hair
    plane = shiftPlane(plane, width, height, (rand() - 0.5) * unit, (rand() - 0.5) * unit, 1);
  }

  // toner speckle, drum streaks and dark edges where the lid did not close
  const speckles = Math.round(width * height * toner * 0.0009);
  for (let s = 0; s < speckles; s += 1) {
    const cx = Math.floor(rand() * width);
    const cy = Math.floor(rand() * height);
    const r = Math.max(1, Math.round(rand() * 1.6 * unit));
    for (let y = -r; y <= r; y += 1) for (let x = -r; x <= r; x += 1) {
      if (x * x + y * y > r * r) continue;
      const px = cx + x;
      const py = cy + y;
      if (px >= 0 && py >= 0 && px < width && py < height) plane[py * width + px] *= 0.15;
    }
  }
  if (options.streaks !== false) {
    const streakCount = 2 + Math.round(toner * 6);
    for (let s = 0; s < streakCount; s += 1) {
      const x0 = Math.floor(rand() * width);
      const w = Math.max(1, Math.round((0.5 + rand() * 2.5) * unit));
      const depth = 0.15 + rand() * 0.4 * (0.4 + toner);
      for (let y = 0; y < height; y += 1) {
        const fade = 0.6 + 0.4 * Math.sin(y / (40 * unit) + s);
        for (let x = x0; x < Math.min(width, x0 + w); x += 1) plane[y * width + x] *= 1 - depth * fade;
      }
    }
  }
  if (options.edges !== false) {
    const band = Math.round(Math.min(width, height) * 0.06);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const d = Math.min(x, y, width - 1 - x, height - 1 - y);
      if (d < band) plane[y * width + x] *= 0.35 + 0.65 * (d / band) ** 0.6 + (rand() - 0.5) * 0.15;
    }
  }

  const rgb = lumaToRgb(plane, width, height, paper, [18, 18, 16]);
  let img = sharp(Buffer.from(rgb), { raw: { width, height, channels: 3 } });
  if (skew) img = img.rotate(skew, { background: rgbToHex(paper) });
  await img.png({ compressionLevel: 9 }).toFile(outputPath);
  return { outputPath, width, height };
}

// ------------------------------------------------------------ Halftone

const CMYK_ANGLES = { c: 15, m: 75, y: 0, k: 45 };
const CMYK_INKS = { c: "#00a3e0", m: "#e5007d", y: "#ffe600", k: "#1a1a1a" };

function cellDots(plane, width, height, cell, angleDeg, shape, gain = 1) {
  // walk a rotated grid that covers the image and sample coverage at each cell centre
  const a = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const diag = Math.ceil(Math.hypot(width, height) / cell) + 2;
  const cx = width / 2;
  const cy = height / 2;
  const marks = [];
  for (let j = -diag / 2; j <= diag / 2; j += 1) {
    for (let i = -diag / 2; i <= diag / 2; i += 1) {
      const u = i * cell;
      const v = j * cell;
      const x = cx + u * cos - v * sin;
      const y = cy + u * sin + v * cos;
      if (x < -cell || y < -cell || x > width + cell || y > height + cell) continue;
      const sx = clamp(Math.round(x), 0, width - 1);
      const sy = clamp(Math.round(y), 0, height - 1);
      const cover = clamp(plane[sy * width + sx] * gain);
      if (cover < 0.02) continue;
      marks.push({ x, y, cover });
    }
  }
  const f = (n) => Math.round(n * 100) / 100;
  return marks
    .map(({ x, y, cover }) => {
      if (shape === "square") {
        const s = cell * Math.sqrt(cover);
        return `<rect x="${f(x - s / 2)}" y="${f(y - s / 2)}" width="${f(s)}" height="${f(s)}" transform="rotate(${angleDeg} ${f(x)} ${f(y)})"/>`;
      }
      if (shape === "line") {
        const t = cell * cover;
        return `<rect x="${f(x - cell / 2)}" y="${f(y - t / 2)}" width="${f(cell + 0.6)}" height="${f(t)}" transform="rotate(${angleDeg} ${f(x)} ${f(y)})"/>`;
      }
      return `<circle cx="${f(x)}" cy="${f(y)}" r="${f((cell / Math.SQRT2) * Math.sqrt(cover))}"/>`;
    })
    .join("");
}

async function halftone(filePath, outputBase, options = {}) {
  const cell = clamp(Number(options.cell) || 10, 3, 80);
  const angle = Number(options.angle ?? 45);
  const shape = ["dot", "square", "line"].includes(options.shape) ? options.shape : "dot";
  const mode = options.mode === "cmyk" ? "cmyk" : "mono";
  const paper = options.paper || "#f4efe4";
  const ink = options.ink || "#1a1a1a";
  // sample on a grid finer than the cell; the output keeps the original size
  const { data, width, height } = await loadRgb(filePath, Number(options.maxSide) || 2400);
  const smooth = (p) => blurPlane(p, width, height, cell / 4, 2);

  let body = "";
  if (mode === "mono") {
    const luma = toLuma(data, width, height);
    const coverage = smooth(luma.map((v) => 1 - v));
    body = `<g fill="${ink}">${cellDots(coverage, width, height, cell, angle, shape)}</g>`;
  } else {
    const n = width * height;
    const planes = { c: new Float32Array(n), m: new Float32Array(n), y: new Float32Array(n), k: new Float32Array(n) };
    for (let i = 0, p = 0; i < n; i += 1, p += 3) {
      const r = data[p] / 255;
      const g = data[p + 1] / 255;
      const b = data[p + 2] / 255;
      const k = 1 - Math.max(r, g, b);
      const d = 1 - k || 1;
      planes.c[i] = (1 - r - k) / d;
      planes.m[i] = (1 - g - k) / d;
      planes.y[i] = (1 - b - k) / d;
      planes.k[i] = k;
    }
    body = ["y", "c", "m", "k"]
      .map((ch) => `<g fill="${CMYK_INKS[ch]}" style="mix-blend-mode:multiply">${cellDots(smooth(planes[ch]), width, height, cell, angle + CMYK_ANGLES[ch] - 45, shape)}</g>`)
      .join("");
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${paper}"/><g style="isolation:isolate">${body}</g></svg>`;
  const outputs = [];
  const wantSvg = options.format === "svg" || options.format === "both";
  const wantPng = options.format !== "svg";
  if (wantSvg) {
    await fs.writeFile(`${outputBase}.svg`, svg);
    outputs.push(`${outputBase}.svg`);
  }
  if (wantPng) {
    await sharp(Buffer.from(svg), { limitInputPixels: false }).png({ compressionLevel: 9 }).toFile(`${outputBase}.png`);
    outputs.push(`${outputBase}.png`);
  }
  return { outputPath: outputs[0], outputs, width, height };
}

// ------------------------------------------------------------ Paper this (spot colour, risograph, ink)

// Riso-style ink set. Values are close to the published colours of common drum inks.
const SPOT_INKS = {
  black: "#1d1d1b",
  blue: "#0078bf",
  "federal-blue": "#3d5588",
  teal: "#00838a",
  green: "#00a95c",
  "fluoro-pink": "#ff48b0",
  "bright-red": "#f15060",
  red: "#e3363b",
  orange: "#ff6c2f",
  yellow: "#ffe800",
  purple: "#765ba7",
  burgundy: "#914e72",
  brown: "#925f52",
  gold: "#bb8b41"
};

const PAPERS = { white: "#f7f5ef", cream: "#f1e7cf", newsprint: "#e4dfd2", kraft: "#c9a77c", grey: "#d6d4cf", black: "#2a2826" };

// Split an RGB image into coverage for each ink with a subtractive (absorbance) model:
// paper * prod(ink_i ^ coverage_i) ≈ pixel. Solved per pixel by least squares, clamped to 0..1.
function separate(rgb, width, height, inks, paperRgb) {
  const n = width * height;
  // Real inks are never perfectly opaque in any channel, so floor them before taking the log.
  const absorb = (c, p) => -Math.log(Math.max(c, 28) / Math.max(p, 1));
  const A = inks.map((ink) => [0, 1, 2].map((ch) => Math.max(0.02, absorb(ink[ch], paperRgb[ch]))));
  const k = A.length;
  // normal matrix (AᵀA)⁻¹Aᵀ for k ≤ 3
  const ata = [...Array(k)].map((_, i) => [...Array(k)].map((__, j) => A[i][0] * A[j][0] + A[i][1] * A[j][1] + A[i][2] * A[j][2]));
  for (let i = 0; i < k; i += 1) ata[i][i] += 0.01; // keeps near-identical inks stable
  const inv = invert(ata);
  const planes = inks.map(() => new Float32Array(n));
  for (let i = 0, p = 0; i < n; i += 1, p += 3) {
    const b = [absorb(rgb[p], paperRgb[0]), absorb(rgb[p + 1], paperRgb[1]), absorb(rgb[p + 2], paperRgb[2])].map((v) => Math.max(0, v));
    const atb = A.map((row) => row[0] * b[0] + row[1] * b[1] + row[2] * b[2]);
    for (let c = 0; c < k; c += 1) {
      let v = 0;
      for (let j = 0; j < k; j += 1) v += inv[c][j] * atb[j];
      planes[c][i] = clamp(v);
    }
  }
  return planes;
}

function invert(m) {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...[...Array(n)].map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c += 1) {
    let pivot = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    const d = a[c][c] || 1e-6;
    for (let j = 0; j < 2 * n; j += 1) a[c][j] /= d;
    for (let r = 0; r < n; r += 1) {
      if (r === c) continue;
      const f = a[r][c];
      for (let j = 0; j < 2 * n; j += 1) a[r][j] -= f * a[c][j];
    }
  }
  return a.map((row) => row.slice(n));
}

// Stochastic screen like a riso master: coverage → random dots, then a little ink spread.
function screenPlane(plane, width, height, screen, seed, unit) {
  if (screen === "solid") return plane;
  const rand = rng(seed);
  const out = new Float32Array(plane.length);
  if (screen === "grain") {
    const noise = blurPlane(Float32Array.from(plane, () => rand()), width, height, 0.5 * unit, 1);
    // stretch blurred noise back to 0..1
    let lo = 1;
    let hi = 0;
    for (const v of noise) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < out.length; i += 1) {
      const t = (noise[i] - lo) / (hi - lo || 1);
      out[i] = clamp((plane[i] - t) * 6 + 0.5);
    }
    return out;
  }
  // "dots": a coarse amplitude screen
  const cell = Math.max(3, Math.round(4 * unit));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const u = ((x % cell) / cell) - 0.5;
    const v = ((y % cell) / cell) - 0.5;
    const d = Math.sqrt(u * u + v * v) / 0.7071;
    out[y * width + x] = clamp((plane[y * width + x] - d) * 8 + 0.5);
  }
  return out;
}

// Ink bleed: spread the ink into the paper and soften the edge, like ink on an absorbent stock.
function bleedPlane(plane, width, height, bleed, unit) {
  if (bleed <= 0) return plane;
  const r = bleed * 2.5 * unit;
  const soft = blurPlane(plane, width, height, r, 2);
  const out = new Float32Array(plane.length);
  for (let i = 0; i < out.length; i += 1) out[i] = clamp(Math.max(plane[i], soft[i] * (1 + bleed * 0.6)));
  return out;
}

async function paperPrint(filePath, outputPath, options = {}) {
  const inkNames = (options.inks || ["fluoro-pink", "blue"]).filter((name) => SPOT_INKS[name]).slice(0, 3);
  if (!inkNames.length) inkNames.push("black");
  const inks = inkNames.map((name) => hexToRgb(SPOT_INKS[name]));
  const paperRgb = hexToRgb(PAPERS[options.paper] || PAPERS.white);
  const misreg = clamp(Number(options.misregistration ?? 30) / 100);
  const bleed = clamp(Number(options.bleed ?? 25) / 100);
  const texture = clamp(Number(options.texture ?? 40) / 100);
  const grain = clamp(Number(options.grain ?? 20) / 100);
  const screen = ["grain", "solid", "dots"].includes(options.screen) ? options.screen : "grain";
  const { data, width, height } = await loadRgb(filePath, Number(options.maxSide) || 2400, PAPERS[options.paper] || PAPERS.white);
  const unit = Math.max(1, Math.min(width, height) / 900);
  const rand = rng(Number(options.seed) || 23);

  const separations = separate(data, width, height, inks, paperRgb);
  const n = width * height;
  const result = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    result[i * 3] = paperRgb[0];
    result[i * 3 + 1] = paperRgb[1];
    result[i * 3 + 2] = paperRgb[2];
  }
  separations.forEach((plane, index) => {
    let layer = screenPlane(plane, width, height, screen, 101 + index, unit);
    layer = bleedPlane(layer, width, height, bleed, unit);
    // every drum lands a little off; the first ink is the key and stays put
    const max = misreg * 10 * unit;
    const dx = index === 0 ? 0 : (rand() - 0.5) * 2 * max;
    const dy = index === 0 ? 0 : (rand() - 0.5) * 2 * max;
    layer = shiftPlane(layer, width, height, dx, dy, 0);
    // uneven ink: big soft blotches where the drum ran light
    const patchy = blurPlane(Float32Array.from(layer, () => rand()), width, height, 12 * unit, 2);
    const ink = inks[index];
    for (let i = 0; i < n; i += 1) {
      const c = layer[i] * (0.86 + 0.28 * patchy[i] * grain * 2 + (1 - grain) * 0.1);
      if (c <= 0) continue;
      // subtractive overprint: multiply transmittance
      for (let ch = 0; ch < 3; ch += 1) {
        const t = Math.max(ink[ch], 1) / Math.max(paperRgb[ch], 1);
        result[i * 3 + ch] *= t ** clamp(c, 0, 1.2);
      }
    }
  });

  const tex = paperTexture(width, height, texture, 31);
  const rgb = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n; i += 1) {
    const g = grain > 0 ? (rand() - 0.5) * grain * 18 : 0;
    for (let ch = 0; ch < 3; ch += 1) rgb[i * 3 + ch] = result[i * 3 + ch] * tex[i] + g;
  }
  await writeRgb(rgb, width, height, outputPath);
  return { outputPath, width, height, inks: inkNames };
}

// ------------------------------------------------------------ Dither

const DITHER_PALETTES = {
  "1bit": ["#000000", "#ffffff"],
  newsprint: ["#1d1d1b", "#efe9dc"],
  "green-screen": ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
  "cga-1": ["#000000", "#55ffff", "#ff55ff", "#ffffff"],
  "mac-4": ["#000000", "#555555", "#aaaaaa", "#ffffff"],
  sepia: ["#2b1d0e", "#6b4a2b", "#b08a5a", "#efdcb5"],
  riso: ["#f7f5ef", "#ff48b0", "#0078bf", "#1d1d1b"]
};

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

async function dither(filePath, outputPath, options = {}) {
  const pixel = clamp(Math.round(Number(options.pixel) || 2), 1, 16);
  const algorithm = ["floyd", "atkinson", "bayer", "threshold"].includes(options.algorithm) ? options.algorithm : "atkinson";
  let palette = DITHER_PALETTES[options.palette] || DITHER_PALETTES["1bit"];
  if (options.palette === "custom") palette = [options.dark || "#000000", options.light || "#ffffff"];
  const pal = palette.map(hexToRgb);
  const meta = await sharp(filePath, { unlimited: true, limitInputPixels: false, ...(/\.svg$/i.test(filePath) ? { density: 300 } : {}) }).metadata();
  const maxSide = Math.round((Number(options.maxSide) || 2400) / pixel);
  const { data, width, height } = await loadRgb(filePath, Math.min(maxSide, Math.round(Math.max(meta.width, meta.height) / pixel)));
  const buf = Float32Array.from(data);
  const nearest = (r, g, b) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pal.length; i += 1) {
      const d = (r - pal[i][0]) ** 2 * 0.3 + (g - pal[i][1]) ** 2 * 0.59 + (b - pal[i][2]) ** 2 * 0.11;
      if (d < bestD) { bestD = d; best = i; }
    }
    return pal[best];
  };
  const spread = (x, y, er, eg, eb, f) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = (y * width + x) * 3;
    buf[p] += er * f;
    buf[p + 1] += eg * f;
    buf[p + 2] += eb * f;
  };
  const out = new Uint8ClampedArray(width * height * 3);
  const step = 255 / Math.max(1, pal.length - 1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 3;
      let r = buf[p];
      let g = buf[p + 1];
      let b = buf[p + 2];
      if (algorithm === "bayer") {
        const t = BAYER4[(y % 4) * 4 + (x % 4)] * step;
        r += t; g += t; b += t;
      }
      const c = nearest(r, g, b);
      out[p] = c[0]; out[p + 1] = c[1]; out[p + 2] = c[2];
      if (algorithm === "floyd" || algorithm === "atkinson") {
        const er = buf[p] - c[0];
        const eg = buf[p + 1] - c[1];
        const eb = buf[p + 2] - c[2];
        if (algorithm === "floyd") {
          spread(x + 1, y, er, eg, eb, 7 / 16);
          spread(x - 1, y + 1, er, eg, eb, 3 / 16);
          spread(x, y + 1, er, eg, eb, 5 / 16);
          spread(x + 1, y + 1, er, eg, eb, 1 / 16);
        } else {
          for (const [dx, dy] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) spread(x + dx, y + dy, er, eg, eb, 1 / 8);
        }
      }
    }
  }
  await sharp(Buffer.from(out), { raw: { width, height, channels: 3 } })
    .resize({ width: width * pixel, height: height * pixel, kernel: "nearest" })
    .png({ compressionLevel: 9, palette: pal.length <= 256 })
    .toFile(outputPath);
  return { outputPath, width: width * pixel, height: height * pixel };
}

// ------------------------------------------------------------ Duotone

const DUOTONE_PRESETS = {
  "ink-paper": ["#1d1d1b", "#efe9dc"],
  "blue-pink": ["#1e2a78", "#ff7eb6"],
  "red-cream": ["#7a1712", "#f6e4c6"],
  "green-yellow": ["#0b3d2e", "#e8f27a"],
  "purple-orange": ["#2e1442", "#ff9b54"],
  cyanotype: ["#0b2a4a", "#e6eef2"]
};

async function duotone(filePath, outputPath, options = {}) {
  const [darkHex, lightHex] = options.preset && DUOTONE_PRESETS[options.preset] ? DUOTONE_PRESETS[options.preset] : [options.dark || "#1d1d1b", options.light || "#efe9dc"];
  const dark = hexToRgb(darkHex);
  const light = hexToRgb(lightHex);
  const contrast = Number(options.contrast ?? 0) / 100; // -1..1
  const { data, width, height } = await loadRgb(filePath, Number(options.maxSide) || 4000);
  const plane = toLuma(data, width, height);
  // stretch to full range first so every photo uses both inks
  let lo = 1;
  let hi = 0;
  for (const v of plane) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = 1 + contrast * 1.5;
  for (let i = 0; i < plane.length; i += 1) {
    const t = (plane[i] - lo) / (hi - lo || 1);
    plane[i] = clamp((t - 0.5) * k + 0.5);
  }
  const rgb = lumaToRgb(plane, width, height, light, dark);
  await writeRgb(rgb, width, height, outputPath);
  return { outputPath, width, height, colors: [darkHex, lightHex] };
}

// ------------------------------------------------------------ registry

const EFFECTS = {
  photocopy: { run: photocopy, suffix: "photocopy" },
  halftone: { run: halftone, suffix: "halftone", base: true },
  paper: { run: paperPrint, suffix: "print" },
  dither: { run: dither, suffix: "dither" },
  duotone: { run: duotone, suffix: "duotone" }
};

module.exports = { EFFECTS, SPOT_INKS, PAPERS, DITHER_PALETTES, DUOTONE_PRESETS, COPY_PAPERS };
