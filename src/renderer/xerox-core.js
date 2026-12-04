/* Photocopy Hell engine, shared by the live preview (renderer) and the export (main/worker).
   Works on a single luma plane (Float32, 0 = black, 1 = white) and returns a new plane.
   Every distance is measured in "units" (the short side / 1000), so a 1200 px preview
   and a 4000 px export show the same texture at the same relative size. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.XeroxCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

  function rng(seed = 1) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) % 1e9) / 1e9;
    };
  }

  // One box-blur pass along a line with a fractional radius (the two end taps are weighted).
  function blurLine(src, dst, start, stride, n, r) {
    const r0 = Math.floor(r);
    const f = r - r0;
    const norm = 1 / (2 * r0 + 1 + 2 * f);
    const at = (i) => src[start + (i < 0 ? 0 : i >= n ? n - 1 : i) * stride];
    let sum = 0;
    for (let i = -r0; i <= r0; i += 1) sum += at(i);
    for (let i = 0; i < n; i += 1) {
      dst[start + i * stride] = (sum + f * (at(i - r0 - 1) + at(i + r0 + 1))) * norm;
      sum += at(i + r0 + 1) - at(i - r0);
    }
  }

  // Separable, anisotropic box blur. passes = 2 or 3 is close to a gaussian.
  function blur(src, width, height, rx, ry, passes = 2) {
    let a = Float32Array.from(src);
    let b = new Float32Array(a.length);
    for (let p = 0; p < passes; p += 1) {
      if (rx > 0.05) {
        for (let y = 0; y < height; y += 1) blurLine(a, b, y * width, 1, width, rx);
        [a, b] = [b, a];
      }
      if (ry > 0.05) {
        for (let x = 0; x < width; x += 1) blurLine(a, b, x, width, height, ry);
        [a, b] = [b, a];
      }
    }
    return a;
  }

  function normalise(plane) {
    let mean = 0;
    for (let i = 0; i < plane.length; i += 1) mean += plane[i];
    mean /= plane.length;
    let v = 0;
    for (let i = 0; i < plane.length; i += 1) v += (plane[i] - mean) ** 2;
    const sd = Math.sqrt(v / plane.length) || 1;
    for (let i = 0; i < plane.length; i += 1) plane[i] = (plane[i] - mean) / sd;
    return plane;
  }

  function whiteNoise(n, rand) {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) out[i] = rand() - 0.5;
    return out;
  }

  // Copier texture: fine toner grain, woven horizontal/vertical fibre from the glass and
  // drum, and slow blotches where the toner is uneven. Zero mean, roughly unit spread.
  function copierTexture(width, height, unit, seed) {
    const rand = rng(seed);
    const n = width * height;
    const fine = normalise(blur(whiteNoise(n, rand), width, height, 0.25 * unit, 0.25 * unit, 1));
    const across = normalise(blur(whiteNoise(n, rand), width, height, 7 * unit, 0.2 * unit, 2));
    const down = normalise(blur(whiteNoise(n, rand), width, height, 0.2 * unit, 7 * unit, 2));
    const blotch = normalise(blur(whiteNoise(n, rand), width, height, 30 * unit, 30 * unit, 2));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) out[i] = 0.35 * fine[i] + 0.6 * across[i] + 0.6 * down[i] + 0.12 * blotch[i];
    return out;
  }

  // Stretch the 0.5%–99.5% range to 0–1 so every photo starts from the same place.
  function autoLevels(plane) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < plane.length; i += 1) hist[Math.round(clamp(plane[i]) * 255)] += 1;
    const cut = plane.length * 0.005;
    let lo = 0;
    let hi = 255;
    for (let acc = 0; lo < 255 && (acc += hist[lo]) < cut; lo += 1);
    for (let acc = 0; hi > 0 && (acc += hist[hi]) < cut; hi -= 1);
    if (hi - lo < 16) return plane;
    const a = lo / 255;
    const s = 255 / (hi - lo);
    for (let i = 0; i < plane.length; i += 1) plane[i] = clamp((plane[i] - a) * s);
    return plane;
  }

  const DEFAULTS = { generations: 3, darkness: 50, contrast: 70, grit: 55, softness: 35, specks: true, streaks: true, edges: false, hard: true, seed: 11 };

  function readOptions(options = {}) {
    const o = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) if (options[key] !== undefined && options[key] !== "") o[key] = options[key];
    return {
      generations: clamp(Math.round(Number(o.generations)), 1, 8),
      darkness: clamp(Number(o.darkness) / 100),
      contrast: clamp(Number(o.contrast) / 100),
      grit: clamp(Number(o.grit) / 100),
      softness: clamp(Number(o.softness) / 100),
      specks: o.specks !== false,
      streaks: o.streaks !== false,
      edges: o.edges === true,
      hard: o.hard !== false,
      seed: Math.round(Number(o.seed)) || 11
    };
  }

  /* luma: Float32Array 0..1. cache: optional {} kept between calls at the same size
     (the preview passes one so dragging a slider does not rebuild the noise). */
  function run(luma, width, height, options = {}, cache = null) {
    const o = readOptions(options);
    const unit = Math.min(width, height) / 1000;
    const n = width * height;
    let p = autoLevels(Float32Array.from(luma));

    const textureFor = (g) => {
      const key = `${width}x${height}:${o.seed}:${g}`;
      if (cache) {
        if (cache.size !== `${width}x${height}:${o.seed}`) {
          for (const k of Object.keys(cache)) delete cache[k];
          cache.size = `${width}x${height}:${o.seed}`;
        }
        if (!cache[key]) cache[key] = copierTexture(width, height, unit, o.seed * 31 + g);
        return cache[key];
      }
      return copierTexture(width, height, unit, o.seed * 31 + g);
    };

    // The first pass sets how dark the copy is; later passes drift a little further the same way.
    const threshold = 0.36 + o.darkness * 0.28; // darkness 0 → 0.36 (light copy), 100 → 0.64 (heavy)
    const steep = 5 + o.contrast * 30;
    const amp = 0.01 + o.grit * 0.09;
    const radius = (0.15 + o.softness * 1.1) * unit;

    // Copier edge enhancement: keeps folds, hair and fabric from melting into flat toner.
    const local = blur(p, width, height, 8 * unit, 8 * unit, 2);
    for (let i = 0; i < n; i += 1) p[i] += 0.9 * (p[i] - local[i]);

    for (let g = 0; g < o.generations; g += 1) {
      const tex = textureFor(g);
      const t = g === 0 ? threshold : 0.5 + (threshold - 0.5) * 0.3;
      const k = g === 0 ? steep * 0.6 : steep;
      for (let i = 0; i < n; i += 1) p[i] += tex[i] * amp;
      p = blur(p, width, height, radius, radius, 1);
      for (let i = 0; i < n; i += 1) p[i] = 1 / (1 + Math.exp(-k * (p[i] - t)));
    }

    const rand = rng(o.seed * 7 + 3);

    if (o.streaks) {
      // Thin vertical drum lines, broken up along their length.
      const count = 2 + Math.floor(rand() * 4);
      for (let s = 0; s < count; s += 1) {
        const x0 = Math.floor(rand() * width);
        const w = Math.max(1, Math.round((0.6 + rand() * 1.8) * unit));
        const depth = 0.35 + rand() * 0.5;
        const breakup = normalise(blur(whiteNoise(height, rand), 1, height, 0, 25 * unit, 2));
        for (let y = 0; y < height; y += 1) {
          if (breakup[y] < -0.2) continue;
          for (let x = x0; x < Math.min(width, x0 + w); x += 1) p[y * width + x] -= depth;
        }
      }
    }

    if (o.specks) {
      // Toner dust that landed in the white.
      const count = Math.round((n / (unit * unit + 1e-6)) * 0.000012 * (0.4 + o.grit));
      for (let s = 0; s < count; s += 1) {
        const cx = Math.floor(rand() * width);
        const cy = Math.floor(rand() * height);
        const r = (0.6 + rand() * rand() * 3.5) * unit;
        const ri = Math.ceil(r);
        for (let y = -ri; y <= ri; y += 1) {
          for (let x = -ri; x <= ri; x += 1) {
            if (x * x + y * y > r * r) continue;
            const px = cx + x;
            const py = cy + y;
            if (px >= 0 && py >= 0 && px < width && py < height) p[py * width + px] -= 0.9;
          }
        }
      }
    }

    if (o.edges) {
      // The lid was not closed: a ragged dark border.
      const band = Math.min(width, height) * 0.05;
      const ragged = blur(whiteNoise(n, rand), width, height, 6 * unit, 6 * unit, 2);
      normalise(ragged);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const i = y * width + x;
          const d = Math.min(x, y, width - 1 - x, height - 1 - y) + ragged[i] * band * 0.25;
          if (d < band) p[i] -= 1.2 * (1 - clamp(d / band)) ** 1.5;
        }
      }
    }

    for (let i = 0; i < n; i += 1) p[i] = o.hard ? (p[i] < 0.5 ? 0 : 1) : clamp(p[i]);
    return p;
  }

  return { run, readOptions, DEFAULTS };
});
