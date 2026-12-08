/* Local AI upscale: Real-ESRGAN (BSD-3-Clause) on this Mac, free, at full resolution, 2× or 4×.
   It shares the Python with PyTorch that Refocus uses (ReproKit's own, or Director's); the model is a
   one-time download of about 67 MB per size into ReproKit's data folder. See upscale.py. */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { ServiceError } = require("./services");
const { read16, write16 } = require("./imaging");
const focus = require("./refocus");

const MODELS = {
  2: { file: "RealESRGAN_x2plus.pth", url: "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.1/RealESRGAN_x2plus.pth", bytes: 67061725 },
  4: { file: "RealESRGAN_x4plus.pth", url: "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth", bytes: 67040989 }
};
// The longest side a result may have (about 180 megapixels at 3:2): beyond it files get unwieldy.
const MAX_OUT = 16384;

const SCRIPT = path.join(__dirname, "upscale.py").replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

let dir = "";
const setup = { running: false, step: "", error: "", scale: null };

function init(dataDir) {
  dir = path.join(dataDir, "upscale");
}

const weightsFor = (scale) => path.join(dir, MODELS[scale].file);
function hasWeights(scale) {
  try {
    return fs.statSync(weightsFor(scale)).size === MODELS[scale].bytes;
  } catch {
    return false;
  }
}

function upscaleStatus() {
  const python = Boolean(focus.pythonPath());
  const supported = process.platform === "darwin" || process.env.REPROKIT_UPSCALE_ANYWHERE === "1"; // the second is for tests
  return {
    supported,
    python,
    models: { 2: hasWeights(2), 4: hasWeights(4) },
    ready: { 2: supported && python && hasWeights(2) && !setup.running, 4: supported && python && hasWeights(4) && !setup.running },
    downloadMb: Math.round(MODELS[4].bytes / 1e6),
    maxOut: MAX_OUT,
    setup: { ...setup }
  };
}

/** One-time setup for a size: Python with PyTorch (unless Refocus already has it) and that size's model. */
function startUpscaleSetup(scale, onChange = () => {}) {
  const s = Number(scale) === 4 ? 4 : 2;
  if (setup.running || upscaleStatus().ready[s]) return upscaleStatus();
  Object.assign(setup, { running: true, step: "Starting", error: "", scale: s });
  onChange();
  (async () => {
    await focus.ensurePython((step) => {
      setup.step = step;
      onChange();
    });
    if (!hasWeights(s)) {
      setup.step = `Downloading the ${s}× model (${Math.round(MODELS[s].bytes / 1e6)} MB)`;
      onChange();
      await fsp.mkdir(dir, { recursive: true });
      const res = await fetch(MODELS[s].url);
      if (!res.ok) throw new Error(`The model could not be downloaded (${res.status}).`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== MODELS[s].bytes) throw new Error("The model download was incomplete. Try again.");
      await fsp.writeFile(`${weightsFor(s)}.part`, buf);
      await fsp.rename(`${weightsFor(s)}.part`, weightsFor(s));
    }
  })()
    .then(() => Object.assign(setup, { running: false, step: "", error: "", scale: null }))
    .catch((e) => Object.assign(setup, { running: false, step: "", error: e.message || String(e), scale: null }))
    .finally(onChange);
  return upscaleStatus();
}

/** Upscales `source` (decoded) 2× or 4×. grain 0..1 keeps some of the original's texture. */
async function upscale({ source, format, scale = 2, grain = 0, signal, onProgress }) {
  const s = Number(scale) === 4 ? 4 : 2;
  if (!upscaleStatus().ready[s]) throw new ServiceError("UPSCALE_NOT_SET_UP", `The free ${s}× upscaler is not set up yet. Use Set up free upscaling first.`, 400);
  const python = focus.pythonPath();
  const t = await read16(source);
  if (Math.max(t.w, t.h) * s > MAX_OUT) {
    const fits = [4, 2].find((x) => Math.max(t.w, t.h) * x <= MAX_OUT);
    throw new ServiceError("TOO_BIG", `${s}× would make this photo ${Math.max(t.w, t.h) * s} px on its long side, past the ${MAX_OUT} px limit.${fits ? ` Use ${fits}× instead.` : ""}`, 400);
  }
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-upscale-"));
  try {
    const inRaw = path.join(work, "in.raw");
    const outRaw = path.join(work, "out.raw");
    await fsp.writeFile(inRaw, Buffer.from(t.data16.buffer, t.data16.byteOffset, t.data16.byteLength));
    await new Promise((resolve, reject) => {
      const proc = spawn(python, [SCRIPT, weightsFor(s), inRaw, outRaw, String(t.w), String(t.h), String(s), String(Math.min(1, Math.max(0, Number(grain) || 0)))], { stdio: ["ignore", "pipe", "pipe"] });
      let err = "";
      let buf = "";
      const stop = () => proc.kill("SIGTERM");
      signal?.addEventListener("abort", stop);
      proc.stdout.on("data", (c) => {
        buf += c;
        for (let i; (i = buf.indexOf("\n")) >= 0;) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          const m = /^progress (\d+) (\d+)/.exec(line);
          if (m) onProgress?.(Number(m[1]) / Number(m[2]));
        }
      });
      proc.stderr.on("data", (c) => {
        err = (err + c).slice(-4000);
      });
      proc.on("error", (e) => reject(new ServiceError("UPSCALE_FAILED", `The upscaler could not start: ${e.message}`, 500)));
      proc.on("close", (code) => {
        signal?.removeEventListener("abort", stop);
        if (signal?.aborted) return reject(new ServiceError("CANCELLED", "Stopped.", 499));
        if (code !== 0) return reject(Object.assign(new ServiceError("UPSCALE_FAILED", `The upscaler failed: ${(err.trim().split("\n").pop() || `exit ${code}`).slice(0, 300)}`, 500), { detail: err.slice(-1500) }));
        resolve();
      });
    });
    let out = await fsp.readFile(outRaw);
    if (out.byteOffset % 2) out = Buffer.from(out);
    const data16 = new Uint16Array(out.buffer, out.byteOffset, out.byteLength / 2);
    const W = t.w * s;
    const H = t.h * s;
    if (data16.length !== W * H * 3) throw new ServiceError("UPSCALE_FAILED", "The upscaler returned a picture of the wrong size.", 500);
    const written = await write16({ w: W, h: H, data16, icc: t.icc, dpi: t.dpi }, format);
    return { ...written, savedSize: `${W}×${H}` };
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
}

module.exports = { init, upscale, upscaleStatus, startUpscaleSetup, MAX_OUT };
