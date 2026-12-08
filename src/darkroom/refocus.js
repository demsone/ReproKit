/* Refocus (from Director): removes slight focus blur on this Mac, free, at full resolution, without
   redrawing the picture (see refocus.py: Restormer's defocus model, MIT licence). It needs Python with
   PyTorch and the model (about 105 MB). If Director has already set it up on this Mac, ReproKit uses
   Director's copy; otherwise it sets up its own in ReproKit's data folder. */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { ServiceError } = require("./services");
const { read16, write16 } = require("./imaging");

const run = promisify(execFile);
const WEIGHTS_URL = "https://github.com/swz30/Restormer/releases/download/v1.0/single_image_defocus_deblurring.pth";
const WEIGHTS_BYTES = 104700429;
const TORCH = "torch==2.10.0";
const TRAINED_PX = 1680;
const BLUR_SIZES = {
  slight: { label: "Slight", factor: 2 },
  normal: { label: "Normal", factor: 1 },
  strong: { label: "Strong", factor: 0.7 }
};
const DIRECTOR_DIR = path.join(os.homedir(), "Library", "Application Support", "Director", "refocus");

// Python cannot read inside the app archive: the packaged app ships the script unpacked.
const SCRIPT = path.join(__dirname, "refocus.py").replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

let ownDir = "";
const setup = { running: false, step: "", error: "" };

function init(dataDir) {
  ownDir = path.join(dataDir, "refocus");
}

function readyIn(dir) {
  const python = fs.existsSync(path.join(dir, "venv", "bin", "python"));
  let weights = false;
  try {
    weights = fs.statSync(path.join(dir, "restormer-defocus.pth")).size === WEIGHTS_BYTES;
  } catch {
    /* not yet */
  }
  return { python, weights, ready: python && weights };
}

function activeDir() {
  if (readyIn(ownDir).ready) return ownDir;
  if (readyIn(DIRECTOR_DIR).ready) return DIRECTOR_DIR;
  return ownDir;
}

function refocusStatus() {
  const dir = activeDir();
  const state = readyIn(dir);
  return {
    ready: state.ready && !setup.running && process.platform === "darwin",
    python: state.python,
    weights: state.weights,
    from: dir === DIRECTOR_DIR ? "Director" : "ReproKit",
    setup: { ...setup },
    dir,
    downloadMb: Math.round(WEIGHTS_BYTES / 1e6),
    supported: process.platform === "darwin"
  };
}

function findUv() {
  const home = os.homedir();
  return [path.join(home, ".local/bin/uv"), "/opt/homebrew/bin/uv", "/usr/local/bin/uv", path.join(home, ".cargo/bin/uv")].find((p) => fs.existsSync(p)) || null;
}

/** The Python with PyTorch that Refocus uses (ReproKit's own, else Director's), or null. Upscale shares it. */
function pythonPath() {
  for (const dir of [ownDir, DIRECTOR_DIR]) {
    const p = path.join(dir, "venv", "bin", "python");
    if (dir && fs.existsSync(p)) return p;
  }
  return null;
}

/** Makes ReproKit's own Python with PyTorch if there is none yet (shared by Refocus and Upscale). */
async function ensurePython(onStep = () => {}) {
  const existing = pythonPath();
  if (existing) return existing;
  const python = path.join(ownDir, "venv", "bin", "python");
  await fsp.mkdir(ownDir, { recursive: true });
  const uv = findUv();
  if (!uv) throw new Error("The local AI tools need uv to set up Python. Install it (brew install uv) and try again.");
  onStep("Setting up Python");
  await run(uv, ["venv", "-p", "3.13", path.join(ownDir, "venv")], { timeout: 600000 });
  onStep("Installing PyTorch (about 400 MB)");
  await run(uv, ["pip", "install", "-p", python, TORCH], { timeout: 1800000, maxBuffer: 1 << 24 });
  return python;
}

/** Sets up Refocus once in ReproKit's data folder: a Python environment with PyTorch, and the model. */
function startRefocusSetup(onChange = () => {}) {
  if (setup.running || refocusStatus().ready) return refocusStatus();
  Object.assign(setup, { running: true, step: "Starting", error: "" });
  onChange();
  const python = path.join(ownDir, "venv", "bin", "python");
  const weights = path.join(ownDir, "restormer-defocus.pth");
  (async () => {
    await fsp.mkdir(ownDir, { recursive: true });
    if (!fs.existsSync(python)) {
      const uv = findUv();
      if (!uv) throw new Error("Refocus needs uv to set up Python. Install it (brew install uv) and try again.");
      setup.step = "Setting up Python";
      onChange();
      await run(uv, ["venv", "-p", "3.13", path.join(ownDir, "venv")], { timeout: 600000 });
      setup.step = "Installing PyTorch (about 400 MB)";
      onChange();
      await run(uv, ["pip", "install", "-p", python, TORCH], { timeout: 1800000, maxBuffer: 1 << 24 });
    }
    if (!readyIn(ownDir).weights) {
      setup.step = "Downloading the model (105 MB)";
      onChange();
      const res = await fetch(WEIGHTS_URL);
      if (!res.ok) throw new Error(`The model could not be downloaded (${res.status}).`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== WEIGHTS_BYTES) throw new Error("The model download was incomplete. Try again.");
      await fsp.writeFile(`${weights}.part`, buf);
      await fsp.rename(`${weights}.part`, weights);
    }
  })()
    .then(() => Object.assign(setup, { running: false, step: "", error: "" }))
    .catch((e) => Object.assign(setup, { running: false, step: "", error: e.message || String(e) }))
    .finally(onChange);
  return refocusStatus();
}

/** Refocuses `source` (decoded). strength 0.25–1.5; blur 'slight' | 'normal' | 'strong'. */
async function refocus({ source, format, strength = 1, blur = "normal", signal, onProgress }) {
  if (!refocusStatus().ready) throw new ServiceError("REFOCUS_NOT_SET_UP", "Refocus is not set up yet. Use Set up Refocus first.", 400);
  const dir = activeDir();
  const python = path.join(dir, "venv", "bin", "python");
  const weights = path.join(dir, "restormer-defocus.pth");
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-refocus-"));
  try {
    const t = await read16(source);
    const scale = Math.min(1, (TRAINED_PX / Math.max(t.w, t.h)) * (BLUR_SIZES[blur] || BLUR_SIZES.normal).factor);
    const inRaw = path.join(work, "in.raw");
    const outRaw = path.join(work, "out.raw");
    await fsp.writeFile(inRaw, Buffer.from(t.data16.buffer, t.data16.byteOffset, t.data16.byteLength));
    await new Promise((resolve, reject) => {
      const proc = spawn(python, [SCRIPT, weights, inRaw, outRaw, String(t.w), String(t.h), String(strength), String(scale)], { stdio: ["ignore", "pipe", "pipe"] });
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
      proc.on("error", (e) => reject(new ServiceError("REFOCUS_FAILED", `Refocus could not start: ${e.message}`, 500)));
      proc.on("close", (code) => {
        signal?.removeEventListener("abort", stop);
        if (signal?.aborted) return reject(new ServiceError("CANCELLED", "Stopped.", 499));
        if (code !== 0) return reject(new ServiceError("REFOCUS_FAILED", `Refocus failed: ${(err.trim().split("\n").pop() || `exit ${code}`).slice(0, 300)}`, 500));
        resolve();
      });
    });
    let out = await fsp.readFile(outRaw);
    if (out.byteOffset % 2) out = Buffer.from(out);
    const data16 = new Uint16Array(out.buffer, out.byteOffset, out.byteLength / 2);
    const written = await write16({ w: t.w, h: t.h, data16, icc: t.icc, dpi: t.dpi }, format);
    return { ...written, savedSize: `${t.w}×${t.h}` };
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
}

module.exports = { init, refocus, refocusStatus, startRefocusSetup, BLUR_SIZES, pythonPath, ensurePython };
