/* Darkroom image services, ported from Director (and MISE before it):
   - Venice.ai (API key; paid per picture from the Venice balance)
   - ChatGPT through the Codex app on this Mac (`codex exec`, the ChatGPT plan, no key)
   - any service that speaks the OpenAI Images API (address, key, model names).
   Keys live in providers.json, readable by this user only, and never go to the window: it only
   sees whether a key is saved. Until ReproKit has its own providers.json it reads Director's (or
   MISE's) on this Mac, so a key set up there works here too. */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn, execFile } = require("node:child_process");

class ServiceError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const SETTINGS_HINT = "the Image services section of the Darkroom ticket";

// ------------------------------------------------------------ Venice

const VENICE_BASE = "https://api.venice.ai/api/v1";
const VENICE_TIMEOUT_MS = 5 * 60 * 1000;

function veniceError(status, body, service = "Venice") {
  const said = (body && (body.error?.message || body.error || body.message || body.details)) || "";
  const text = typeof said === "string" ? said : JSON.stringify(said);
  if (status === 401 || status === 403) return new ServiceError("SERVICE_KEY", `${service} did not accept the API key. Check it in ${SETTINGS_HINT}.`, 401);
  if (status === 402) return new ServiceError("SERVICE_BALANCE", `${service}: the balance is used up. Top up at venice.ai, then try again.`, 402);
  if (status === 422) return new ServiceError("CONTENT_POLICY", `${service} refused this picture under its content policy.${text ? ` (${text})` : ""}`, 422);
  if (status === 429) return new ServiceError("RATE_LIMITED", `${service} is busy (too many requests). Wait a moment and try again.`, 429);
  if (status === 400 || status === 415) return new ServiceError("SERVICE_REJECTED", `${service} rejected the request: ${text || "bad request"}`, 400);
  return new ServiceError("SERVICE_FAILED", `${service} failed (${status})${text ? `: ${text}` : ""}`, 502);
}

const b64 = (buf) => Buffer.from(buf).toString("base64");

function veniceClient({ apiKey, fetchImpl = globalThis.fetch, base = VENICE_BASE }) {
  if (!apiKey) throw new ServiceError("NO_KEY", `Add your Venice API key in ${SETTINGS_HINT} first.`, 400);
  async function call(method, route, body, { binary = false, signal } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), VENICE_TIMEOUT_MS);
    const stop = () => ctrl.abort();
    signal?.addEventListener("abort", stop);
    let res;
    try {
      res = await fetchImpl(`${base}${route}`, {
        method,
        headers: { Authorization: `Bearer ${apiKey}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal
      });
    } catch (err) {
      if (signal?.aborted) throw new ServiceError("CANCELLED", "Stopped.", 499);
      throw new ServiceError("SERVICE_UNREACHABLE", err.name === "AbortError" ? "Venice took too long to answer." : `Venice could not be reached (${err.message}). Is this Mac online?`, 504);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    const type = res.headers.get("content-type") || "";
    if (!res.ok) {
      let err = null;
      try {
        err = type.includes("json") ? await res.json() : { error: (await res.text()).slice(0, 300) };
      } catch {
        /* empty */
      }
      throw veniceError(res.status, err);
    }
    if (res.headers.get("x-venice-is-content-violation") === "true") throw new ServiceError("CONTENT_POLICY", "Venice blocked this picture under its content policy.", 422);
    if (binary && type.startsWith("image/")) return { bytes: Buffer.from(await res.arrayBuffer()), mime: type.split(";")[0], headers: res.headers };
    return { json: await res.json(), headers: res.headers };
  }

  return {
    async models(type) {
      return (await call("GET", `/models?type=${encodeURIComponent(type)}`)).json.data || [];
    },
    async balance() {
      return (await call("GET", "/billing/balance")).json;
    },
    // One image: /image/edit. Two or three: /image/multi-edit (the first is the base).
    async edit({ model, images, prompt, safeMode = true, signal }) {
      if (!images.length) throw new ServiceError("NO_REFERENCE", "Choose an image to edit.", 400);
      const common = { prompt, safe_mode: safeMode, output_format: "png" };
      const out = images.length === 1
        ? await call("POST", "/image/edit", { ...common, model, image: b64(images[0]) }, { binary: true, signal })
        : await call("POST", "/image/multi-edit", { ...common, modelId: model, images: images.map(b64) }, { binary: true, signal });
      if (!out.bytes) throw new ServiceError("NO_IMAGE", "Venice answered without a picture.", 502);
      return { images: [{ bytes: out.bytes, mime: out.mime }] };
    },
    async upscale({ image, scale = 2, signal }) {
      const out = await call("POST", "/image/upscale", { image: b64(image), scale: scale === 4 ? 4 : 2 }, { binary: true, signal });
      return { images: [{ bytes: out.bytes, mime: out.mime || "image/png" }] };
    },
    async removeBackground({ image, signal }) {
      const out = await call("POST", "/image/background-remove", { image: b64(image) }, { binary: true, signal });
      return { images: [{ bytes: out.bytes, mime: out.mime || "image/png" }] };
    },
    // A text reply (as in MISE): used to enhance a prompt.
    async chat({ model, system, user, signal }) {
      const { json } = await call("POST", "/chat/completions", {
        model, messages: [{ role: "system", content: system }, { role: "user", content: user }],
        venice_parameters: { include_venice_system_prompt: false }
      }, { signal });
      return String(json.choices?.[0]?.message?.content || "").trim();
    }
  };
}

// Price of one picture in USD from a model's listing (model_spec.pricing), or null if unknown.
function priceOf(model, { resolution, tool = "generate", scale = 2 } = {}) {
  const p = model?.model_spec?.pricing;
  if (!p) return null;
  const usd = (v) => (v && typeof v.usd === "number" ? v.usd : typeof v === "number" ? v : null);
  if (tool === "upscale") return usd(p.upscale?.[`${scale}x`]) ?? usd(p.upscale) ?? null;
  const tier = resolution && p.resolutions?.[resolution];
  if (tier) return usd(tier);
  const direct = usd(tool === "edit" ? p.inpaint : p.generation) ?? usd(p.inpaint) ?? usd(p.generation);
  if (direct !== null) return direct;
  const first = p.resolutions && Object.values(p.resolutions)[0];
  return usd(first);
}

// ------------------------------------------------------------ ChatGPT through Codex

// The two approved ChatGPT image profiles (same as Director and MISE). The model fixes the effort.
const CODEX_MODELS = [
  { id: "gpt-5.6-sol", name: "Sol 5.6 High", effort: "high" },
  { id: "gpt-6.2-astra", name: "Astra 6.2 Medium", effort: "medium" }
];
const effortFor = (model) => (CODEX_MODELS.find((m) => m.id === model) || CODEX_MODELS[0]).effort;
const CODEX_TIMEOUT_MS = 12 * 60 * 1000;

// Where the codex command is: a saved path, the usual install places, the Codex app's own copy,
// every nvm Node (newest first), and last the login shell's PATH (a Finder-launched app does not
// get the shell's PATH, which is how a codex installed with npm under nvm can go missing).
const semverDesc = (a, b) => {
  const n = (v) => v.replace(/^v/, "").split(".").map((x) => Number(x) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return (y[i] || 0) - (x[i] || 0);
  return 0;
};

function loginShellCodex() {
  return new Promise((resolve) => {
    const shell = process.env.SHELL && /\/(zsh|bash)$/.test(process.env.SHELL) ? process.env.SHELL : "/bin/zsh";
    execFile(shell, ["-lc", "command -v codex"], { timeout: 5000 }, (err, out) => {
      const found = String(out || "").trim().split("\n").pop();
      resolve(!err && found && found.startsWith("/") ? found : null);
    });
  });
}

async function findCodex(saved) {
  const home = os.homedir();
  const candidates = [
    saved,
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
    path.join(home, ".local/bin/codex"),
    path.join(home, ".npm-global/bin/codex"),
    "/Applications/Codex.app/Contents/Resources/codex",
    path.join(home, "Applications/Codex.app/Contents/Resources/codex")
  ].filter(Boolean);
  try {
    const nvm = path.join(home, ".nvm/versions/node");
    for (const v of (await fsp.readdir(nvm)).sort(semverDesc)) candidates.push(path.join(nvm, v, "bin/codex"));
  } catch {
    /* no nvm */
  }
  for (const c of candidates) {
    try {
      await fsp.access(c, fs.constants.X_OK);
      if ((await fsp.stat(c)).isFile()) return c;
    } catch {
      /* next */
    }
  }
  return loginShellCodex();
}

function runCodex(codexPath, args, { signal, cwd }) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PATH: `${path.dirname(codexPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH || ""}` };
    const proc = spawn(codexPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => proc.kill("SIGTERM"), CODEX_TIMEOUT_MS);
    const abort = () => proc.kill("SIGTERM");
    signal?.addEventListener("abort", abort);
    proc.stdout.on("data", (c) => {
      out += c;
    });
    proc.stderr.on("data", (c) => {
      err += c;
      if (err.length > 20000) err = err.slice(-20000);
    });
    proc.on("error", (e) => {
      clearTimeout(timer);
      reject(new ServiceError("CODEX_MISSING", `Codex could not start (${e.message}). Check the Codex path in ${SETTINGS_HINT}.`, 500));
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(new ServiceError("CANCELLED", "Stopped.", 499));
      resolve({ code, out, err });
    });
  });
}

const codexEvents = (out) => out.split("\n").map((line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}).filter(Boolean);

// Lines Codex prints on stderr on every run that say nothing about the picture.
const CODEX_NOISE = /websocket|rmcp|Reading (additional )?(prompt|input) from stdin|426 Upgrade Required|mcp_client|AuthorizationRequired/i;
const codexStderr = (err) => String(err || "").split("\n").map((l) => l.trim()).filter((l) => l && !CODEX_NOISE.test(l));

function codexFailure(ev, err, code) {
  const e = ev.find((x) => x.type === "error" || x.type === "turn.failed");
  const lines = codexStderr(err);
  const msg = String(e?.message || e?.error?.message || lines.filter((l) => /ERROR|error:/i.test(l)).pop() || lines.pop() || (code ? `Codex stopped with exit code ${code}.` : "Codex did not finish."));
  let out;
  if (/not logged in|sign in|log in|login|unauthori[sz]ed|\b401\b|token.*(expired|invalid)|refresh token/i.test(msg)) out = new ServiceError("CODEX_SIGNED_OUT", "Codex is not signed in to ChatGPT on this Mac. Open Terminal and run `codex login` (or open the Codex app and sign in), then try again.", 401);
  else if (/usage limit|rate limit|quota|too many requests|\b429\b/i.test(msg)) out = new ServiceError("CODEX_LIMIT", `ChatGPT usage limit reached: ${msg.slice(0, 300)}`, 429);
  else if (/model.*(not (found|supported|available)|does not exist|unknown)|unsupported model/i.test(msg)) out = new ServiceError("CODEX_MODEL", `ChatGPT did not accept the model: ${msg.slice(0, 300)}. Choose the other ChatGPT model, or update Codex.`, 400);
  else if (/network|ENOTFOUND|ECONNREFUSED|ECONNRESET|timed? ?out|stream disconnected|error sending request/i.test(msg)) out = new ServiceError("CODEX_OFFLINE", `Codex could not reach ChatGPT: ${msg.slice(0, 300)}. Is this Mac online?`, 504);
  else if (/unexpected argument|unrecognized|Usage: codex/i.test(msg)) out = new ServiceError("CODEX_VERSION", `This version of Codex does not understand ReproKit's request (${msg.slice(0, 200)}). Update Codex, then try again.`, 502);
  else out = new ServiceError("CODEX_FAILED", `Codex: ${msg.slice(0, 300)}`, 502);
  out.detail = lines.slice(-15).join("\n");
  return out;
}

function codexClient({ codexPath, codexHome = path.join(os.homedir(), ".codex") }) {
  if (!codexPath) throw new ServiceError("CODEX_MISSING", "Codex was not found on this Mac. Install the Codex app (or CLI) and sign in, or set its path.", 400);
  const base = (model, effort) => ["exec", "--json", "--skip-git-repo-check", "-s", "read-only", "-m", model, "-c", `model_reasoning_effort="${["medium", "high"].includes(effort) ? effort : "medium"}"`];
  return {
    // One picture per run. Codex runs read-only in an empty folder: it cannot change your photos.
    async generate({ model, effort, prompt, images = [], signal }) {
      const cwd = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-codex-"));
      try {
        const refs = images.length ? `\nThe ${images.length === 1 ? "attached image is" : `${images.length} attached images are`} the reference${images.length === 1 ? "" : "s"} (in order: ${images.map((_, i) => `image ${i + 1}`).join(", ")}). Edit or combine them as the prompt says; keep the photograph exactly as it is apart from the requested fix.` : "";
        const instruction = `Use your image generation tool to create exactly one image: a single photograph, never a grid, diptych, collage or several panels. Do not run shell commands, read or write files, or ask questions.${refs}\n\nPrompt:\n${prompt}\n\nWhen the image is made, reply only: DONE`;
        // The prompt goes before the images: `--image` takes every value that follows it.
        const args = [...base(model, effort), instruction, ...images.flatMap((p) => ["-i", p])];
        const { out, err, code } = await runCodex(codexPath, args, { signal, cwd });
        const ev = codexEvents(out);
        const thread = ev.find((e) => e.type === "thread.started")?.thread_id;
        if (!thread) throw codexFailure(ev, err, code);
        if (ev.some((e) => e.type === "turn.failed") && !ev.some((e) => e.type === "turn.completed")) throw codexFailure(ev, err, code);
        const dir = path.join(codexHome, "generated_images", thread);
        let files = [];
        try {
          files = (await fsp.readdir(dir)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort();
        } catch {
          /* none */
        }
        if (!files.length) {
          if (!ev.some((e) => e.type === "turn.completed")) throw codexFailure(ev, err, code);
          const said = ev.filter((e) => e.type === "item.completed" && e.item?.type === "agent_message").map((e) => e.item.text).pop();
          throw new ServiceError("NO_IMAGE", `ChatGPT finished without making a picture${said && !/^\s*DONE\b/.test(said) ? ` and said: "${String(said).slice(0, 240)}"` : ""}. Try again, or rephrase the prompt.`, 502);
        }
        const last = files[files.length - 1];
        const ext = path.extname(last).toLowerCase();
        return { images: [{ bytes: await fsp.readFile(path.join(dir, last)), mime: ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg" }] };
      } finally {
        await fsp.rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    },

    // A text reply (as in Director): Codex writes its last message to a file.
    async chat({ model, effort, system, user, signal, reply: rule = "Reply with the prompt text only." }) {
      const cwd = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-codex-"));
      try {
        const outFile = path.join(cwd, "reply.txt");
        const args = [...base(model, effort), "-o", outFile, `${system}\n\nDo not run shell commands or use tools. ${rule}\n\n${user}`];
        const { out, err, code } = await runCodex(codexPath, args, { signal, cwd });
        let reply = "";
        try {
          reply = (await fsp.readFile(outFile, "utf8")).trim();
        } catch {
          /* none */
        }
        if (!reply) reply = codexEvents(out).filter((e) => e.type === "item.completed" && e.item?.type === "agent_message").map((e) => e.item.text).pop() || "";
        if (!reply) throw codexFailure(codexEvents(out), err, code);
        return reply.trim();
      } finally {
        await fsp.rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    },

    // A quick check that makes no picture: the version, the sign-in, and one tiny text reply.
    async test({ model, effort, signal }) {
      const cwd = await fsp.mkdtemp(path.join(os.tmpdir(), "reprokit-codex-"));
      const started = Date.now();
      try {
        const version = (await runCodex(codexPath, ["--version"], { signal, cwd })).out.trim();
        const login = await runCodex(codexPath, ["login", "status"], { signal, cwd });
        const said = `${login.out}\n${login.err}`.trim();
        if (login.code !== 0 || /not logged in/i.test(said)) throw new ServiceError("CODEX_SIGNED_OUT", "Codex is not signed in to ChatGPT on this Mac. Open Terminal and run `codex login` (or open the Codex app and sign in), then test again.", 401);
        const { out, err, code } = await runCodex(codexPath, [...base(model, effort), "Do not run commands or use tools. Reply only: OK"], { signal, cwd });
        const ev = codexEvents(out);
        const reply = ev.filter((e) => e.type === "item.completed" && e.item?.type === "agent_message").map((e) => e.item.text).pop();
        if (!reply || !ev.some((e) => e.type === "turn.completed")) throw codexFailure(ev, err, code);
        return { version, signedIn: said.split("\n").find((l) => /logged in/i.test(l)) || "Signed in", model, reply: String(reply).slice(0, 80), seconds: Math.round((Date.now() - started) / 100) / 10 };
      } finally {
        await fsp.rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    }
  };
}

// ------------------------------------------------------------ OpenAI-Images-compatible services

function customClient({ name = "Custom service", baseUrl, apiKey, fetchImpl = globalThis.fetch }) {
  if (!baseUrl) throw new ServiceError("NO_SERVICE", `${name}: add its address first.`, 400);
  const root = baseUrl.replace(/\/+$/, "");
  async function call(route, init, signal) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), VENICE_TIMEOUT_MS);
    const stop = () => ctrl.abort();
    signal?.addEventListener("abort", stop);
    let res;
    try {
      res = await fetchImpl(`${root}${route}`, { ...init, headers: { ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}), ...(init.headers || {}) }, signal: ctrl.signal });
    } catch (err) {
      if (signal?.aborted) throw new ServiceError("CANCELLED", "Stopped.", 499);
      throw new ServiceError("SERVICE_UNREACHABLE", `${name} could not be reached (${err.message}).`, 504);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      /* not json */
    }
    if (!res.ok) {
      const msg = json?.error?.message || json?.error || `status ${res.status}`;
      if (res.status === 401 || res.status === 403) throw new ServiceError("SERVICE_KEY", `${name} did not accept the API key.`, 401);
      throw new ServiceError("SERVICE_FAILED", `${name}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`, res.status === 422 ? 422 : 502);
    }
    return json;
  }
  async function pictures(json) {
    const out = [];
    for (const d of json?.data || []) {
      if (d.b64_json) out.push({ bytes: Buffer.from(d.b64_json, "base64"), mime: "image/png" });
      else if (d.url) {
        const r = await fetchImpl(d.url);
        out.push({ bytes: Buffer.from(await r.arrayBuffer()), mime: (r.headers.get("content-type") || "image/png").split(";")[0] });
      }
    }
    if (!out.length) throw new ServiceError("NO_IMAGE", `${name} answered without a picture.`, 502);
    return out;
  }
  return {
    async edit({ model, images, prompt, signal }) {
      const form = new FormData();
      form.append("model", model);
      form.append("prompt", prompt);
      images.forEach((b, i) => form.append(images.length > 1 ? "image[]" : "image", new Blob([b], { type: "image/png" }), `image-${i + 1}.png`));
      return { images: await pictures(await call("/images/edits", { method: "POST", body: form }, signal)) };
    }
  };
}

// ------------------------------------------------------------ settings

// Edits take up to six images, as many as each model allows (as in MISE and Characters).
const MAX_EDIT_IMAGES = 6;
// How many images a Venice edit model takes: constraints.maxInputImages, else three (multi-edit);
// combineImages false means one; never more than six.
const maxImagesOf = (m) => {
  const c = m?.model_spec?.constraints || {};
  if (c.combineImages === false) return 1;
  return Math.min(MAX_EDIT_IMAGES, Number(c.maxInputImages) || Number(m?.model_spec?.capabilities?.maxInputImages) || 3);
};

// A custom service as saved by ReproKit, Director, MISE or Characters (models as a list or "a, b").
function cleanCustom(s, old = {}) {
  const baseUrl = text(s.baseUrl ?? s.url ?? s.address, 300);
  if (baseUrl && !/^https?:\/\//.test(baseUrl)) throw new ServiceError("BAD_ADDRESS", `${s.name || "Service"}: the address must start with http:// or https://`, 400);
  return {
    id: /^custom-[a-z0-9]{6,}$/.test(s.id || "") ? s.id : `custom-${crypto.randomBytes(4).toString("hex")}`,
    name: text(s.name, 60) || "Custom service",
    baseUrl,
    apiKey: s.removeKey ? "" : typeof s.apiKey === "string" && s.apiKey.trim() ? text(s.apiKey, 300) : old.apiKey || "",
    models: (Array.isArray(s.models) ? s.models : String(s.models || s.model || "").split(",")).map((m) => text(typeof m === "string" ? m : m?.id, 120)).filter(Boolean).slice(0, 20)
  };
}

const DEFAULTS = { venice: { apiKey: "", safeMode: true, includedModels: "" }, codex: { path: "", model: "gpt-5.6-sol" }, custom: [] };
const MODEL_CACHE_MS = 10 * 60 * 1000;
const hint = (key) => (key ? `••••${key.slice(-4)}` : "");
const text = (v, max = 400) => String(v ?? "").trim().slice(0, max);
const SUPPORT = path.join(os.homedir(), "Library", "Application Support");
const OTHER_APPS = {
  director: { name: "Director", file: path.join(SUPPORT, "Director", "providers.json") },
  mise: { name: "MISE", file: path.join(SUPPORT, "MISE", "providers.json") }
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

class Services {
  constructor(file) {
    this.file = file;
    this.config = structuredClone(DEFAULTS);
    this.source = "none"; // "own" | "director" | "mise" | "none"
    this.cache = new Map();
    this.codexPath = null;
  }

  apply(saved) {
    this.config = {
      venice: { ...DEFAULTS.venice, ...(saved?.venice || {}) },
      codex: { ...DEFAULTS.codex, ...(saved?.codex || {}) },
      custom: Array.isArray(saved?.custom) ? saved.custom.slice(0, 8).map((x) => {
        try {
          return cleanCustom(x, x);
        } catch {
          return null;
        }
      }).filter(Boolean) : []
    };
    if (!CODEX_MODELS.some((m) => m.id === this.config.codex.model)) this.config.codex.model = DEFAULTS.codex.model;
  }

  // ReproKit's own settings first; otherwise Director's, then MISE's, read as they are.
  async load() {
    const own = readJson(this.file);
    if (own) {
      this.apply(own);
      this.source = "own";
    } else {
      const found = Object.entries(OTHER_APPS).find(([, app]) => readJson(app.file));
      this.apply(found ? readJson(found[1].file) : null);
      this.source = found ? found[0] : "none";
    }
    this.cache.clear();
    this.codexPath = await findCodex(this.config.codex.path);
    return this;
  }

  async save() {
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.config, null, 1), { mode: 0o600 });
    await fsp.rename(tmp, this.file);
    this.source = "own";
  }

  status() {
    const c = this.config;
    return {
      source: this.source,
      sourceName: this.source === "own" ? "ReproKit" : OTHER_APPS[this.source]?.name || "",
      venice: { configured: !!c.venice.apiKey, keyHint: hint(c.venice.apiKey), safeMode: c.venice.safeMode !== false },
      codex: { found: !!this.codexPath, path: this.codexPath || "", savedPath: c.codex.path || "", model: c.codex.model, models: CODEX_MODELS },
      custom: c.custom.map((s) => ({ id: s.id, name: s.name, baseUrl: s.baseUrl, models: s.models || [], configured: !!s.baseUrl, keyHint: hint(s.apiKey) })),
      available: Object.fromEntries(Object.entries(OTHER_APPS).map(([id, app]) => [id, !!readJson(app.file)]))
    };
  }

  // A key is replaced only when a new one is typed; removeKey clears it. Saving writes ReproKit's own file.
  async update(patch = {}) {
    const c = this.config;
    if (patch.venice) {
      if (typeof patch.venice.apiKey === "string" && patch.venice.apiKey.trim()) c.venice.apiKey = text(patch.venice.apiKey, 300);
      if (patch.venice.removeKey === true) c.venice.apiKey = "";
      if ("safeMode" in patch.venice) c.venice.safeMode = patch.venice.safeMode !== false;
      this.cache.clear();
    }
    if (patch.codex) {
      if ("model" in patch.codex) {
        if (!CODEX_MODELS.some((m) => m.id === patch.codex.model)) throw new ServiceError("BAD_MODEL", "ChatGPT pictures use Sol 5.6 High or Astra 6.2 Medium.", 400);
        c.codex.model = patch.codex.model;
      }
      if ("path" in patch.codex) {
        c.codex.path = text(patch.codex.path, 500);
        this.codexPath = await findCodex(c.codex.path);
      }
    }
    if (Array.isArray(patch.custom)) {
      c.custom = patch.custom.slice(0, 8).map((s) => {
        const cleaned = cleanCustom(s, c.custom.find((o) => o.id === s.id) || {});
        if (!cleaned.baseUrl) throw new ServiceError("NO_ADDRESS", `${cleaned.name}: add its address (for example https://api.example.com/v1).`, 400);
        if (!cleaned.models.length) throw new ServiceError("NO_MODEL", `${cleaned.name}: add at least one model name.`, 400);
        return cleaned;
      });
    }
    await this.save();
    return this.status();
  }

  // Copies Director's or MISE's settings into ReproKit's own file. Their Venice key and ChatGPT
  // choice replace ReproKit's; their own services are added, and ReproKit's own services are kept.
  // Director's and MISE's files are only read, never changed.
  async importFrom(appId) {
    const app = OTHER_APPS[appId];
    const saved = app && readJson(app.file);
    if (!saved) throw new ServiceError("NOT_FOUND", `${app?.name || "That app"}'s image service settings were not found on this Mac.`, 404);
    const mine = this.source === "own" ? this.config.custom : [];
    this.apply(saved);
    const names = new Set(this.config.custom.map((x) => x.name.toLowerCase()));
    this.config.custom = [...this.config.custom, ...mine.filter((x) => !names.has(x.name.toLowerCase()))].slice(0, 8);
    this.cache.clear();
    this.codexPath = await findCodex(this.config.codex.path);
    await this.save();
    return this.status();
  }

  venice() {
    return veniceClient({ apiKey: this.config.venice.apiKey });
  }

  codex() {
    return codexClient({ codexPath: this.codexPath });
  }

  // Text services that can enhance a prompt: Venice (its text models) and ChatGPT (both models).
  async writers() {
    const out = [];
    if (this.config.venice.apiKey) {
      try {
        const text = (await this.veniceModels("text")).filter((m) => !m.model_spec?.offline);
        const def = text.find((m) => m.model_spec?.traits?.includes("default"));
        const sorted = [...(def ? [def] : []), ...text.filter((m) => m !== def)];
        out.push({ id: "venice", name: "Venice", models: sorted.map((m) => ({ id: m.id, name: m.model_spec?.name || m.id })), error: null });
      } catch (err) {
        out.push({ id: "venice", name: "Venice", models: [], error: err.message });
      }
    } else {
      out.push({ id: "venice", name: "Venice", models: [], error: "Add a Venice API key under Image services." });
    }
    out.push({ id: "codex", name: "ChatGPT", models: CODEX_MODELS.map((m) => ({ id: m.id, name: m.name })), defaultModel: this.config.codex.model, error: this.codexPath ? null : "Codex was not found on this Mac." });
    return out;
  }

  // Rewrites a prompt with Venice or ChatGPT. Only text is sent: never the photo.
  async enhance({ service, model, system, user, signal, reply }) {
    if (service === "codex") {
      const m = CODEX_MODELS.some((x) => x.id === model) ? model : this.config.codex.model;
      return { text: await this.codex().chat({ model: m, effort: "medium", system, user, signal, reply }), model: m };
    }
    if (service === "venice") {
      let m = model;
      if (!m) {
        const list = await this.veniceModels("text").catch(() => []);
        m = (list.find((x) => x.model_spec?.traits?.includes("default")) || list[0])?.id;
      }
      if (!m) throw new ServiceError("NO_MODEL", "Venice listed no text models.", 502);
      return { text: await this.venice().chat({ model: m, system, user, signal }), model: m };
    }
    throw new ServiceError("NO_SERVICE", "Choose Venice or ChatGPT to enhance the prompt.", 400);
  }

  // Looks for Codex again, then checks the sign-in and gets one short reply from the chosen model.
  async testCodex(model = this.config.codex.model) {
    this.codexPath = await findCodex(this.config.codex.path);
    const m = CODEX_MODELS.some((x) => x.id === model) ? model : this.config.codex.model;
    const result = await this.codex().test({ model: m, effort: effortFor(m) });
    return { ...result, path: this.codexPath };
  }

  custom(id) {
    const s = this.config.custom.find((x) => x.id === id);
    if (!s) throw new ServiceError("NO_SERVICE", "That image service is not set up any more.", 404);
    return customClient({ name: s.name, baseUrl: s.baseUrl, apiKey: s.apiKey });
  }

  async veniceModels(type) {
    const hit = this.cache.get(type);
    if (hit && Date.now() - hit.at < MODEL_CACHE_MS) return hit.data;
    const data = await this.venice().models(type);
    this.cache.set(type, { at: Date.now(), data });
    return data;
  }

  // As in MISE: models Venice runs itself (privacy "private") count as included with the plan.
  included(m) {
    if (!m) return false;
    const list = String(this.config.venice.includedModels || "").split(/[\s,]+/).filter(Boolean);
    return list.length ? list.includes(m.id) : m.model_spec?.privacy === "private";
  }

  priceFor(m, options) {
    return m && this.included(m) ? null : priceOf(m, options);
  }

  // Services and the edit models each offers. Venice lists come from Venice itself, with prices.
  async list({ allTools, promptTools, codexTools = promptTools }) {
    const out = [];
    if (this.config.venice.apiKey) {
      const entry = { id: "venice", name: "Venice", kind: "venice", models: [], tools: allTools, error: null, balance: null, upscalePrice: { 2: null, 4: null } };
      try {
        const edit = await this.veniceModels("inpaint");
        const shown = edit.filter((m) => !m.model_spec?.offline).map((m) => ({ id: m.id, name: m.model_spec?.name || m.id, price: this.priceFor(m, { tool: "edit" }), included: this.included(m), maxImages: maxImagesOf(m) }));
        entry.models = [...shown.filter((m) => m.included), ...shown.filter((m) => !m.included)];
        try {
          const up = (await this.veniceModels("upscale"))[0];
          if (up && !this.included(up)) entry.upscalePrice = { 2: priceOf(up, { tool: "upscale", scale: 2 }) ?? 0.02, 4: priceOf(up, { tool: "upscale", scale: 4 }) ?? 0.08 };
        } catch {
          /* optional */
        }
        try {
          entry.balance = await this.venice().balance();
        } catch {
          /* optional (beta endpoint) */
        }
      } catch (err) {
        entry.error = err.message;
      }
      out.push(entry);
    } else {
      out.push({ id: "venice", name: "Venice", kind: "venice", models: [], tools: [], error: "Add a Venice API key under Image services." });
    }
    out.push({
      id: "codex",
      name: "ChatGPT (Codex)",
      kind: "codex",
      tools: codexTools,
      models: CODEX_MODELS.map((m) => ({ id: m.id, name: m.name, price: null, maxImages: MAX_EDIT_IMAGES })),
      defaultModel: this.config.codex.model,
      error: this.codexPath ? null : "Codex was not found on this Mac. Install Codex (or the Codex app) and sign in to ChatGPT, or set the Codex path under Image services."
    });
    for (const s of this.config.custom) {
      out.push({ id: s.id, name: s.name, kind: "custom", tools: promptTools, models: (s.models || []).map((id) => ({ id, name: id, price: null, maxImages: MAX_EDIT_IMAGES })), error: !s.baseUrl ? "No address set" : !(s.models || []).length ? "No model names set" : null });
    }
    return out;
  }
}

module.exports = { ServiceError, Services, priceOf, maxImagesOf, MAX_EDIT_IMAGES, CODEX_MODELS, effortFor, OTHER_APPS, veniceClient, customClient, codexClient, findCodex };
