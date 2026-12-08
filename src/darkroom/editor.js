/* Darkroom Retouch: Director's Retouch editor, standalone. Open a photo, fix it, compare, save.
   Nothing is kept in a library: each fix is a new version in a session folder that is deleted when
   ReproKit quits (or the photo is closed). The original is never changed; a version is saved next to
   it (never overwriting) or wherever you choose with Save As. Every fix keeps the photograph and
   changes only what was asked, and comes back at exactly the source's pixel size and format. */

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");
const { ServiceError, Services, priceOf, maxImagesOf, MAX_EDIT_IMAGES, CODEX_MODELS, effortFor } = require("./services");
const img = require("./imaging");
const focus = require("./refocus");
const ups = require("./upscale");

// ------------------------------------------------------------ the fixes (as in Director)

const TOOLS = {
  refocus: { label: "Refocus", working: "Refocusing on this Mac", sameSize: false, suffix: "refocused" },
  dustbuster: { label: "Dust buster", working: "Busting dust on this Mac", sameSize: false, suffix: "dusted" },
  grain: { label: "Grain & film", working: "Adding film grain", sameSize: false, suffix: "film" },
  sharpen: { label: "Sharpen", working: "Sharpening", sameSize: true, suffix: "sharpened" },
  denoise: { label: "Denoise", working: "Denoising", sameSize: true, suffix: "denoised" },
  dust: { label: "Dust & Scratches", working: "Cleaning dust and scratches", sameSize: true, suffix: "cleaned" },
  spots: { label: "Remove Sensor Spots", working: "Removing sensor spots", sameSize: true, suffix: "spotted" },
  fringe: { label: "Fix Fringing", working: "Fixing fringing", sameSize: true, suffix: "defringed" },
  tones: { label: "Recover Highlights / Shadows", working: "Recovering highlights and shadows", sameSize: true, suffix: "recovered" },
  straighten: { label: "Straighten / Perspective", working: "Straightening", sameSize: true, suffix: "straightened" },
  restore: { label: "Restore Old Photo", working: "Restoring", sameSize: true, suffix: "restored" },
  fix: { label: "Fix", working: "Fixing", sameSize: true, suffix: "fixed" },
  edit: { label: "Edit", working: "Editing", sameSize: true, suffix: "edited" },
  mask: { label: "Fix painted area", working: "Fixing the painted area", sameSize: true, suffix: "fixed-area" },
  upscale: { label: "Upscale", working: "Upscaling", sameSize: false },
  print: { label: "Print Ready", working: "Making it print ready", sameSize: false },
  background: { label: "Remove background", working: "Removing the background", sameSize: false, suffix: "no-background" }
};
const LOCAL = ["refocus", "dustbuster", "grain"];
const PRESET_TOOLS = ["sharpen", "denoise", "dust", "spots", "fringe", "tones", "straighten", "restore"];
const PROMPT_TOOLS = [...PRESET_TOOLS, "fix", "edit"];
// ChatGPT can also repaint a painted area (the mask goes with the photo as image 2).
// ChatGPT can also repaint a painted area. Upscale runs free on this Mac (Real-ESRGAN) or with Venice:
// ChatGPT answers at about 1.5K px, so it cannot really enlarge a photo.
const CODEX_TOOLS = [...PROMPT_TOOLS, "mask"];
const VENICE_ONLY = ["background"];
const NEEDS_VENICE_OR_CHATGPT = ["mask"];
const MAC = "mac"; // the free local upscaler, offered as a service for Upscale

const PRINT_SIZES = {
  "8x10": { label: "8×10 in", inches: 10 },
  A4: { label: "A4", inches: 11.69 },
  "11x14": { label: "11×14 in", inches: 14 },
  A3: { label: "A3", inches: 16.54 },
  A2: { label: "A2", inches: 23.39 },
  A1: { label: "A1", inches: 33.11 }
};
const PPI = 300;
const AI_UPSCALE_LIMIT = 4000;

const SHARPEN_PROMPT = "This is a real photograph that is very slightly out of focus (the focus ring was turned a fraction too far). Your only job is to remove that slight focus blur, the way a perfect deconvolution would: the same pixels, a little crisper. This is NOT a retouch, beauty edit or re-render.\n\n"
  + "THE FACE AND EYES ARE LOCKED. Do not redraw, reshape, enlarge, brighten, recolour, whiten or \"fix\" the eyes, irises, pupils, eyelids, lashes, brows, gaze direction, catchlights, makeup, lips, nose, skin or face shape. Do not change the expression. If in doubt, leave the face as it is; a slightly soft eye is far better than a different eye. Do not smooth or retouch skin; keep every pore, mark and hair.\n\n"
  + "Keep everything else exactly as it is: the framing and crop, the composition, every subject and object, the exact colours, white balance, saturation, contrast and brightness (do not add contrast or saturation), the light and shadows, the background blur and the mood. Fabric patterns, text, tiles and other repeating detail must keep their exact shape, spacing and colour: never invent a new pattern. Do not add, remove, restyle or move anything.\n\n"
  + "Sharpen gently: no halos, no ringing, no crunchy or over-sharpened texture, no plastic or painted look, no HDR look; keep the natural sensor grain. One single photograph with the same aspect ratio.";
const KEEP = "Keep everything else exactly as it is: the framing and crop, composition, every subject and object, expressions, colours, tones, light, shadows and mood. Do not add, remove, restyle or move anything; do not beautify, smooth skin, change faces, eyes or expressions, or invent detail the original does not suggest. Do not change contrast, saturation or white balance. One single photograph with the same aspect ratio.";
const PRESETS = {
  sharpen: SHARPEN_PROMPT,
  denoise: `Remove the digital noise from this photograph (high-ISO luminance and colour noise, blotchy shadows). Keep real texture and fine detail: hair, skin pores, fabric, foliage and edges must stay crisp, not smeared or waxy. Keep a fine, natural, even grain so it still looks like a photograph. ${KEEP}`,
  dust: `This photograph is a scan of film or a print. Remove the dust specks, hairs, lint, scratches and small blemishes that came from the film, the print or the scanner. Keep the film grain exactly as it is and do not remove anything that is really part of the scene (stars, freckles, raindrops, texture). ${KEEP}`,
  spots: `Remove the sensor dust spots from this photograph: the soft, round, darker blobs that sit in the same place on every frame, most visible in skies, walls and other plain areas. Fill each one so it matches its surroundings, including the grain. Change nothing else. ${KEEP}`,
  fringe: `Remove the chromatic aberration from this photograph: the purple, magenta, green or cyan fringes along high-contrast edges (branches against the sky, window frames, backlit hair, bright highlights). Make those edges neutral and clean, as the lens should have drawn them. Do not change any real colours in the scene. ${KEEP}`,
  tones: "Recover the highlights and shadows of this photograph, like careful darkroom dodging and burning. Bring back detail and texture in the bright areas (skies, clouds, white clothing, skin highlights) and open the deep shadows just enough to see what is in them, without lifting the blacks to grey and without the flat, haloed HDR look. Keep the overall exposure, contrast, colour, mood and the photographer's intent. Keep the framing, crop, composition, every subject and object exactly as they are; do not add, remove or invent anything. One single photograph with the same aspect ratio.",
  straighten: "Straighten this photograph: level a tilted horizon and correct converging verticals so that buildings and other upright lines stand straight, as a shift lens or a careful perspective correction would. Crop only as little as needed to remove the empty corners the correction leaves, and keep the subject and composition. Do not add, remove, restyle or move anything, and do not change colours, tones, light or mood. One single photograph with the same aspect ratio.",
  restore: "Restore this old photograph or scan of an old print. Repair cracks, tears, creases, stains, spots, scratches and missing corners; bring back the faded contrast and correct the colour shift of age (yellowing, magenta or cyan cast) so it looks as it did when it was new. Keep it a photograph of its time: keep its grain, softness and character, keep black and white as black and white, and do not colourise, modernise or invent faces or detail that is not there. Keep the people, their faces and expressions, the framing and the composition exactly as they are. One single photograph with the same aspect ratio."
};
const FIX_PROMPT = (note) => `This is a finished photograph. Make only this fix: ${note}\n\nKeep everything else exactly as it is: the framing and crop, composition, every subject and object, expressions, colours, tones, light, shadows, grain and mood. Do not add, remove, restyle or move anything that the fix does not need; do not beautify or invent detail. One single photograph with the same aspect ratio.`;
// Edit: your prompt as it is. With more images, image 1 is the photo being edited.
const EDIT_PROMPT = (note, count) => (count > 1
  ? `Image 1 is the photograph to edit. ${count === 2 ? "Image 2 is a reference" : `Images 2 to ${count} are references`}: use ${count === 2 ? "it" : "them"} as the prompt says. Keep image 1's framing and aspect ratio. One single photograph, never a grid or collage.\n\n${note}`
  : note);
const MASK_PROMPT = (note) => `Image 2 is a mask. Change only the area that is white in image 2; keep everything else in image 1 exactly as it is, pixel for pixel. Blend the change seamlessly, matching the surrounding light, colour and grain. Fix: ${note}`;

const text = (v, max = 400) => String(v ?? "").trim().slice(0, max);
const newId = () => crypto.randomBytes(6).toString("hex");
const now = () => new Date().toISOString();

// Failures go to ~/Library/Logs/ReproKit/retouch.log (with Codex's own last lines), so a problem
// that only happens on one Mac can be read afterwards. Keys are never written.
let logFile = "";
function logFailure(what, err) {
  const line = `${now()} ${what} failed [${err.code || "FAILED"}] ${err.message || err}${err.detail ? `\n    ${String(err.detail).replace(/\n/g, "\n    ")}` : ""}\n`;
  console.error(`[darkroom] ${line.trim()}`);
  if (!logFile) return;
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 512 * 1024) fs.renameSync(logFile, `${logFile}.old`);
    fs.appendFileSync(logFile, line);
  } catch {
    /* logging is best effort */
  }
}

// Enhance prompt: what the writer is asked to do, by fix.
const ENHANCE_SYSTEM = `You improve prompts for AI photo editing. The user writes what they want changed in a photograph; you rewrite it as one clear, specific instruction an image-edit model will follow well.
Rules:
- Keep the user's intent exactly. Do not add new changes, subjects, styles or objects they did not ask for.
- Fix spelling and grammar, resolve vague words into concrete visual terms (what, where in the frame, how much), and keep it short: one to four sentences.
- Say what must stay unchanged when it matters (faces, framing, colours, grain).
- Write in English, in plain sentences. No lists, no headings, no quotes around it, no explanation.
- Reply with the prompt only.`;
const ENHANCE_CONTEXT = {
  edit: (n) => (n > 1 ? `The edit model receives ${n} images: image 1 is the photograph being edited; images 2 to ${n} are references the prompt can refer to as "image 2", "image 3" and so on.` : "The edit model receives one image: the photograph being edited."),
  fix: () => "This is a single fix to a finished photograph; everything else must stay as it is.",
  mask: () => "The user painted over an area; only that area changes. Describe what to do in the painted area only.",
  preset: (label) => `This is an extra note added to a "${label}" fix; keep it to what the note adds.`
};

// ------------------------------------------------------------ the session

let sessionDir = "";
let services = null;
let send = () => {};
let runEffect = null;
const photos = new Map();
const jobs = new Map();

function publicVersion(v) {
  return { ...v, missing: !fs.existsSync(v.path) };
}

function publicPhoto(p) {
  return {
    id: p.id, path: p.path, filename: p.filename, format: p.format, size: p.size, view: p.view, thumb: p.thumb,
    missing: !fs.existsSync(p.path), versions: p.versions.map(publicVersion)
  };
}

function publicJob(j) {
  const { abort, ...rest } = j; // eslint-disable-line no-unused-vars
  return rest;
}

const emitJob = (job) => send({ type: "job", job: publicJob(job) });

async function openPhoto(filePath) {
  const known = [...photos.values()].find((p) => p.path === filePath);
  if (known) return known;
  if (!img.EDITABLE.test(filePath)) throw new ServiceError("BAD_FILE", `${path.basename(filePath)} is not a photo Retouch can open.`, 400);
  const id = newId();
  const cache = path.join(sessionDir, id);
  const decoded = await img.decode(filePath, cache);
  const size = await img.pixelSize(decoded);
  const photo = {
    id, path: filePath, decoded, filename: path.basename(filePath), format: img.houseFormat(filePath),
    size: img.sizeLabel(size), view: await img.viewOf(decoded, cache), thumb: await img.thumbOf(decoded, cache), versions: []
  };
  photos.set(id, photo);
  return photo;
}

async function closePhoto(id) {
  const p = photos.get(id);
  if (!p) return;
  for (const j of jobs.values()) if (j.photoId === id && j.status === "running") j.abort.abort();
  photos.delete(id);
  await fsp.rm(path.join(sessionDir, id), { recursive: true, force: true });
}

function findVersion(versionId) {
  for (const p of photos.values()) {
    const v = p.versions.find((x) => x.id === versionId);
    if (v) return { photo: p, version: v };
  }
  throw new ServiceError("NOT_FOUND", "That version is no longer open.", 404);
}

// ------------------------------------------------------------ jobs

function startJob(input) {
  const photo = photos.get(input.photoId);
  if (!photo) throw new ServiceError("NOT_FOUND", "That photo is no longer open.", 404);
  const tool = String(input.tool || "");
  if (!TOOLS[tool]) throw new ServiceError("BAD_TOOL", "Choose a fix.", 400);
  const source = input.versionId ? photo.versions.find((v) => v.id === input.versionId) : null;
  if (input.versionId && !source) throw new ServiceError("NOT_FOUND", "That version no longer exists.", 404);
  const sourcePath = source ? source.path : photo.decoded;
  if (!fs.existsSync(sourcePath)) throw new ServiceError("MISSING", `The ${source ? "version" : "original"} file is missing: ${source ? sourcePath : photo.path}`, 404);
  const note = text(input.note, 2000);
  if ((tool === "fix" || tool === "mask") && !note) throw new ServiceError("NO_NOTE", "Say what to fix first.", 400);
  if (tool === "edit" && !note) throw new ServiceError("NO_PROMPT", "Write a prompt first.", 400);
  const references = tool === "edit" ? (Array.isArray(input.references) ? input.references : []).map((r) => String(r)) : [];
  if (references.length > MAX_EDIT_IMAGES - 1) throw new ServiceError("TOO_MANY_IMAGES", `At most ${MAX_EDIT_IMAGES} images: this photo and ${MAX_EDIT_IMAGES - 1} more. Remove some first.`, 400);
  for (const r of references) {
    if (!path.isAbsolute(r) || !img.EDITABLE.test(r) || !fs.existsSync(r)) throw new ServiceError("BAD_REFERENCE", `${path.basename(r)} is not an image Retouch can use (or it has moved).`, 400);
  }
  if (tool === "mask" && !input.mask) throw new ServiceError("NO_MASK", "Paint over the area to fix first.", 400);
  const service = LOCAL.includes(tool) ? "local" : String(input.service || "");
  if (VENICE_ONLY.includes(tool) && service !== "venice") throw new ServiceError("NOT_SUPPORTED", `${TOOLS[tool].label} needs Venice.`, 400);
  if (NEEDS_VENICE_OR_CHATGPT.includes(tool) && !["venice", "codex"].includes(service)) throw new ServiceError("NOT_SUPPORTED", `${TOOLS[tool].label} needs Venice or ChatGPT.`, 400);
  if (tool === "upscale" && ![MAC, "venice"].includes(service)) throw new ServiceError("NOT_SUPPORTED", "Upscale runs on this Mac (free) or with Venice.", 400);
  if (tool === "upscale" && service === MAC && !ups.upscaleStatus().ready[Number(input.scale) === 4 ? 4 : 2]) throw new ServiceError("UPSCALE_NOT_SET_UP", "The free upscaler is not set up yet. Use Set up free upscaling first.", 400);
  if (tool === "print" && !PRINT_SIZES[input.printSize]) throw new ServiceError("NO_SIZE", "Choose a print size.", 400);
  if (tool === "refocus" && !focus.refocusStatus().ready) throw new ServiceError("REFOCUS_NOT_SET_UP", "Refocus is not set up yet. Use Set up Refocus first.", 400);
  const scale = Number(input.scale) === 4 ? 4 : 2;
  const job = {
    id: newId(), photoId: photo.id, tool, service, model: input.model || "", status: "running",
    label: tool === "upscale" ? `Upscaling ${scale}×` : tool === "print" ? `Making it print ready (${PRINT_SIZES[input.printSize].label})` : TOOLS[tool].working,
    startedAt: now(), finishedAt: null, error: null, versionId: null, abort: new AbortController()
  };
  jobs.set(job.id, job);
  for (const j of [...jobs.values()].filter((x) => x.status !== "running").slice(0, Math.max(0, jobs.size - 40))) jobs.delete(j.id);
  execute(job, { ...input, tool, note, scale, references, sourcePath, parentId: source ? source.id : null, photo })
    .then((v) => {
      job.status = "done";
      job.versionId = v.id;
    })
    .catch((err) => {
      job.status = job.abort.signal.aborted ? "cancelled" : "failed";
      job.error = { code: err.code || "FAILED", message: err.message || String(err) };
      if (job.status === "failed") logFailure(`${job.label} · ${job.service}${job.model ? ` · ${job.model}` : ""}`, err);
    })
    .finally(() => {
      job.finishedAt = now();
      emitJob(job);
      if (job.status === "done") send({ type: "photo", photo: publicPhoto(photo), versionId: job.versionId });
    });
  emitJob(job);
  return job;
}

// Print Ready: the exact pixel size for a print at 300 ppi, with 300 ppi written into the file. The
// full-size source is resized here; only a small photo (under about 4000 px) that is too small for
// the print is first enlarged 2× with Venice's AI upscaler.
async function printReady(job, input, temp, signal) {
  const size = PRINT_SIZES[input.printSize];
  const target = Math.round(size.inches * PPI);
  const src = await img.pixelSize(input.sourcePath);
  const longest = Math.max(src.width, src.height);
  if (longest < target && longest < AI_UPSCALE_LIMIT && ups.upscaleStatus().ready[2]) {
    // The free upscaler on this Mac enlarges it 2× at full resolution, then it is sized for the print.
    job.service = MAC;
    const dir = await fsp.mkdtemp(path.join(require("node:os").tmpdir(), "reprokit-print-"));
    temp.push({ cleanup: () => fsp.rm(dir, { recursive: true, force: true }) });
    const big = await ups.upscale({ source: input.sourcePath, format: "tiff16", scale: 2, grain: 0.25, signal });
    const bigFile = path.join(dir, "up.tif");
    await fsp.writeFile(bigFile, big.bytes);
    const done = await img.finishPicture({ file: bigFile, source: input.sourcePath, format: input.photo.format, fit: "longest", longest: target, dpi: PPI });
    return { ...done, model: `${size.label} at ${PPI} ppi · upscaled 2× on this Mac`, costUsd: null };
  }
  if (longest < target && longest < AI_UPSCALE_LIMIT) {
    if (!services.config.venice.apiKey) throw new ServiceError("NEEDS_UPSCALER", `This photo is ${longest} px on its long side; ${size.label} at ${PPI} ppi needs ${target} px. Enlarging it needs the free upscaler (choose Upscale 2× and set it up once) or a Venice key.`, 400);
    job.service = "venice";
    const s = await img.serviceCopy(input.sourcePath, 2048);
    temp.push(s);
    const up = (await services.venice().upscale({ image: s.bytes, scale: 2, signal })).images[0];
    const ups = await services.veniceModels("upscale").catch(() => []);
    const costUsd = ups[0] && services.included(ups[0]) ? null : priceOf(ups[0], { tool: "upscale", scale: 2 }) ?? 0.02;
    const done = await img.finishPicture({ bytes: up.bytes, source: input.sourcePath, format: input.photo.format, fit: "longest", longest: target, dpi: PPI });
    return { ...done, model: `${size.label} at ${PPI} ppi · AI upscale 2×`, costUsd };
  }
  job.service = "local";
  const done = await img.finishPicture({ file: input.sourcePath, source: input.sourcePath, format: input.photo.format, fit: "longest", longest: target, dpi: PPI });
  return { ...done, model: `${size.label} at ${PPI} ppi${longest < target ? " · enlarged on this Mac" : ""}`, costUsd: null };
}

async function execute(job, input) {
  const { tool, note, sourcePath, photo } = input;
  const signal = job.abort.signal;
  const stopped = () => {
    if (signal.aborted) throw new ServiceError("CANCELLED", "Stopped.", 499);
  };
  const refCount = 1 + (input.references || []).length;
  const prompt = PRESETS[tool] ? (note ? `${PRESETS[tool]}\n\nAlso: ${note}` : PRESETS[tool]) : tool === "fix" ? FIX_PROMPT(note) : tool === "mask" ? MASK_PROMPT(note) : tool === "edit" ? EDIT_PROMPT(note, refCount) : "";
  // Reference images for Edit: copies (upright, sRGB JPEG) of the other pictures, never the files themselves.
  const referenceCopies = async (longest) => {
    const out = [];
    for (const r of input.references || []) {
      const c = await img.serviceCopy(r, longest);
      temp.push(c);
      out.push(c);
    }
    return out;
  };
  let picture = null;
  let finished = null;
  let model = input.model || "";
  let costUsd = null;
  const temp = [];
  try {
    if (tool === "refocus") {
      const blur = focus.BLUR_SIZES[input.blur] ? input.blur : "normal";
      const strength = Math.min(1.5, Math.max(0.25, Number(input.strength) || 1));
      const base = job.label;
      const r = await focus.refocus({
        source: sourcePath, format: photo.format, strength, blur, signal,
        onProgress: (f) => {
          job.label = `${base} (${Math.round(f * 100)}%)`;
          emitJob(job);
        }
      });
      job.label = base;
      model = `Restormer defocus · ${focus.BLUR_SIZES[blur].label.toLowerCase()} blur · strength ${Math.round(strength * 100)}%`;
      finished = { bytes: r.bytes, ext: r.ext, serviceSize: "", savedSize: r.savedSize };
    } else if (tool === "dustbuster" || tool === "grain") {
      const dir = path.join(sessionDir, photo.id, "work");
      await fsp.mkdir(dir, { recursive: true });
      const out = path.join(dir, `${newId()}${img.EXT[photo.format]}`);
      const options = { ...(input.options || {}), format: photo.format };
      const r = await runEffect(tool === "grain" ? "grain" : "dust", sourcePath, out, options);
      model = r.note || "";
      finished = { bytes: await fsp.readFile(out), ext: img.EXT[photo.format], serviceSize: "", savedSize: img.sizeLabel({ width: r.width, height: r.height }) };
      await fsp.rm(out, { force: true });
    } else if (tool === "upscale" && job.service === MAC) {
      const base = job.label;
      const r = await ups.upscale({
        source: sourcePath, format: photo.format, scale: input.scale, grain: input.grain, signal,
        onProgress: (f) => {
          job.label = `${base} (${Math.round(f * 100)}%)`;
          emitJob(job);
        }
      });
      job.label = base;
      const g = Math.round((Number(input.grain) || 0) * 100);
      model = `Real-ESRGAN ${input.scale}× on this Mac${g ? ` · texture ${g}%` : ""}`;
      finished = { bytes: r.bytes, ext: r.ext, serviceSize: "", savedSize: r.savedSize };
    } else if (tool === "print") {
      finished = await printReady(job, input, temp, signal);
      ({ model, costUsd } = finished);
    } else if (job.service === "venice") {
      const v = services.venice();
      const safeMode = services.config.venice.safeMode !== false;
      if (tool === "upscale") {
        const src = await img.serviceCopy(sourcePath, input.scale === 4 ? 1024 : 2048);
        temp.push(src);
        const ups = await services.veniceModels("upscale").catch(() => []);
        picture = (await v.upscale({ image: src.bytes, scale: input.scale, signal })).images[0];
        model = `upscale ${input.scale}×`;
        costUsd = ups[0] && services.included(ups[0]) ? null : priceOf(ups[0], { tool: "upscale", scale: input.scale }) ?? (input.scale === 4 ? 0.08 : 0.02);
      } else if (tool === "background") {
        const src = await img.serviceCopy(sourcePath, 2400);
        temp.push(src);
        picture = (await v.removeBackground({ image: src.bytes, signal })).images[0];
        model = "background remover";
      } else {
        if (!model) throw new ServiceError("NO_MODEL", "Choose a Venice model.", 400);
        const models = await services.veniceModels("inpaint").catch(() => []);
        const chosen = models.find((m) => m.id === model);
        costUsd = services.priceFor(chosen, { tool: "edit" });
        const max = chosen ? maxImagesOf(chosen) : 3;
        if (tool === "edit" && refCount > max) throw new ServiceError("TOO_MANY_IMAGES", `${chosen?.model_spec?.name || model} takes ${max === 1 ? "one image" : `up to ${max} images`}. Remove ${refCount - max}, or choose another model.`, 400);
        const src = await img.serviceCopy(sourcePath, 2048);
        temp.push(src);
        const images = [src.bytes, ...(tool === "edit" ? (await referenceCopies(1536)).map((c) => c.bytes) : [])];
        if (tool === "mask") {
          const painted = Buffer.from(String(input.mask).replace(/^data:image\/png;base64,/, ""), "base64");
          images.push(await sharp(painted).resize(src.width, src.height, { fit: "fill" }).flatten({ background: "#000" }).png().toBuffer());
        }
        picture = (await v.edit({ model, images, prompt, safeMode, signal })).images[0];
      }
    } else if (job.service === "codex") {
      model = CODEX_MODELS.some((m) => m.id === model) ? model : services.config.codex.model;
      const src = await img.serviceCopy(sourcePath, 2048);
      temp.push(src);
      const files = [src.file];
      if (tool === "edit") files.push(...(await referenceCopies(1536)).map((c) => c.file));
      if (tool === "mask") {
        const painted = Buffer.from(String(input.mask).replace(/^data:image\/png;base64,/, ""), "base64");
        const maskFile = path.join(path.dirname(src.file), "mask.png");
        await sharp(painted).resize(src.width, src.height, { fit: "fill" }).flatten({ background: "#000" }).png().toFile(maskFile);
        files.push(maskFile);
      }
      picture = (await services.codex().generate({ model, effort: effortFor(model), prompt, images: files, signal })).images[0];
    } else if (job.service.startsWith("custom-")) {
      if (!model) throw new ServiceError("NO_MODEL", "Choose a model for this service.", 400);
      const src = await img.serviceCopy(sourcePath, 2048);
      temp.push(src);
      const images = [src.bytes, ...(tool === "edit" ? (await referenceCopies(1536)).map((c) => c.bytes) : [])];
      picture = (await services.custom(job.service).edit({ model, images, prompt, signal })).images[0];
    } else {
      throw new ServiceError("NO_SERVICE", "Choose an image service.", 400);
    }
    stopped();
    if (!picture && !finished) throw new ServiceError("NO_IMAGE", "The service answered without a picture.", 502);

    // Fixes come back at exactly the source's pixel size, in the original's format and colour.
    // Upscales keep their new size. A cut-out stays PNG (transparency).
    if (picture) {
      if (tool === "background") {
        const out = await sharp(picture.bytes).png().toBuffer({ resolveWithObject: true });
        finished = { bytes: out.data, ext: ".png", serviceSize: img.sizeLabel(out.info), savedSize: img.sizeLabel(out.info) };
      } else {
        finished = await img.finishPicture({ bytes: picture.bytes, source: sourcePath, format: photo.format, fit: tool === "upscale" ? "none" : "match" });
      }
    }
    stopped();
    const dir = path.join(sessionDir, photo.id);
    await fsp.mkdir(dir, { recursive: true });
    const base = path.parse(photo.filename).name;
    const suffix = tool === "upscale" ? `upscaled-${input.scale}x` : tool === "print" ? `print-${input.printSize}` : TOOLS[tool].suffix;
    let out = path.join(dir, `${base}-${suffix}${finished.ext}`);
    for (let n = 2; fs.existsSync(out); n += 1) out = path.join(dir, `${base}-${suffix}-${n}${finished.ext}`);
    await fsp.writeFile(out, finished.bytes);
    const version = {
      id: newId(), parentId: input.parentId, path: out, tool, scale: tool === "upscale" ? input.scale : null, service: job.service, model, note, prompt, costUsd,
      references: (input.references || []).map((r) => path.basename(r)),
      serviceSize: finished.serviceSize || "", savedSize: finished.savedSize || img.sizeLabel(await img.pixelSize(out)), savedTo: null, createdAt: now(),
      view: await img.viewOf(out, path.join(dir, "views")), thumb: await img.thumbOf(out, path.join(dir, "views"))
    };
    photo.versions.push(version);
    return version;
  } finally {
    for (const t of temp) await t.cleanup().catch(() => {});
  }
}

// ------------------------------------------------------------ saving

async function uniqueBeside(dir, name) {
  const ext = path.extname(name);
  const stem = name.slice(0, -ext.length || undefined);
  let out = path.join(dir, name);
  for (let n = 2; fs.existsSync(out); n += 1) out = path.join(dir, `${stem}-${n}${ext}`);
  return out;
}

// Saves a copy next to the original, e.g. "IMG_0042-sharpened.jpg". Never overwrites anything.
async function saveNext(versionId) {
  const { photo, version } = findVersion(versionId);
  const dir = path.dirname(photo.path);
  if (!fs.existsSync(dir)) throw new ServiceError("MISSING", `The original's folder is not available: ${dir}`, 404);
  const out = await uniqueBeside(dir, path.basename(version.path));
  await fsp.copyFile(version.path, out, fs.constants.COPYFILE_EXCL);
  version.savedTo = out;
  return { photo: publicPhoto(photo), savedTo: out };
}

async function saveTo(versionId, target) {
  const { photo, version } = findVersion(versionId);
  const ext = path.extname(version.path);
  const out = path.extname(target).toLowerCase() === ext.toLowerCase() ? target : `${target}${ext}`;
  if (path.resolve(out) === path.resolve(photo.path)) throw new ServiceError("ORIGINAL", "That is the original. Choose another name: Retouch never overwrites the original.", 400);
  await fsp.copyFile(version.path, out);
  version.savedTo = out;
  return { photo: publicPhoto(photo), savedTo: out };
}

function deleteVersion(versionId) {
  const { photo, version } = findVersion(versionId);
  for (const v of photo.versions) if (v.parentId === version.id) v.parentId = version.parentId;
  photo.versions = photo.versions.filter((v) => v.id !== version.id);
  fs.rmSync(version.path, { force: true });
  if (version.view !== version.path) fs.rmSync(version.view, { force: true });
  fs.rmSync(version.thumb, { force: true });
  return publicPhoto(photo);
}

// ------------------------------------------------------------ wiring

function register(ipcMain, { app, dialog, shell, BrowserWindow, effect }) {
  sessionDir = path.join(app.getPath("temp"), `reprokit-darkroom-${process.pid}`);
  focus.init(app.getPath("userData"));
  ups.init(app.getPath("userData"));
  services = new Services(path.join(app.getPath("userData"), "providers.json"));
  try {
    logFile = path.join(app.getPath("logs"), "retouch.log");
  } catch {
    logFile = path.join(app.getPath("userData"), "retouch.log");
  }
  const ready = services.load().catch((err) => console.error(`[darkroom] image services: ${err.message}`));
  runEffect = effect;
  send = (payload) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("darkroom-event", payload);
  };
  app.on("will-quit", () => {
    try {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  });

  const handle = (channel, fn) => ipcMain.handle(channel, async (_event, payload = {}) => {
    try {
      await ready;
      return { ok: true, data: await fn(payload) };
    } catch (err) {
      return { ok: false, error: err.message || String(err), code: err.code || "FAILED" };
    }
  });

  handle("darkroom-open", async ({ paths = [] }) => {
    const out = [];
    const errors = [];
    for (const p of paths) {
      try {
        out.push(publicPhoto(await openPhoto(p)));
      } catch (err) {
        errors.push({ path: p, error: err.message });
      }
    }
    return { photos: out, errors };
  });
  handle("darkroom-photo", async ({ id }) => {
    const p = photos.get(id);
    if (!p) throw new ServiceError("NOT_FOUND", "That photo is no longer open.", 404);
    return publicPhoto(p);
  });
  handle("darkroom-close", async ({ id }) => closePhoto(id));
  handle("darkroom-tools", async () => ({
    printSizes: Object.entries(PRINT_SIZES).map(([id, s]) => ({ id, label: s.label, pixels: Math.round(s.inches * PPI) }))
  }));
  handle("darkroom-services", async () => {
    const list = await services.list({ allTools: Object.keys(TOOLS).filter((t) => !LOCAL.includes(t)), promptTools: PROMPT_TOOLS, codexTools: CODEX_TOOLS });
    const st = ups.upscaleStatus();
    // The free upscaler is always listed for Upscale on a Mac; the ticket offers its one-time setup.
    if (st.supported) list.unshift({ id: MAC, name: "This Mac (free)", kind: "mac", tools: ["upscale"], models: [], error: null });
    return list;
  });
  handle("darkroom-upscale", async () => ups.upscaleStatus());
  handle("darkroom-upscale-setup", async ({ scale }) => ups.startUpscaleSetup(scale, () => send({ type: "upscale", status: ups.upscaleStatus() })));
  handle("darkroom-writers", async () => services.writers());
  handle("darkroom-enhance-prompt", async ({ text: raw, tool, references = 0, service, model }) => {
    const prompt = text(raw, 2000);
    if (!prompt) throw new ServiceError("NO_PROMPT", "Write a prompt first, then enhance it.", 400);
    const n = 1 + Math.max(0, Math.min(MAX_EDIT_IMAGES - 1, Number(references) || 0));
    const context = tool === "edit" ? ENHANCE_CONTEXT.edit(n) : tool === "mask" ? ENHANCE_CONTEXT.mask() : tool === "fix" ? ENHANCE_CONTEXT.fix() : ENHANCE_CONTEXT.preset(TOOLS[tool]?.label || "photo");
    try {
      const out = await services.enhance({ service: String(service || ""), model: String(model || ""), system: ENHANCE_SYSTEM, user: `${context}\n\nThe user's prompt:\n${prompt}` });
      const cleaned = out.text.replace(/^["'“”]+|["'“”]+$/g, "").replace(/^(enhanced |improved )?prompt:\s*/i, "").trim();
      if (!cleaned) throw new ServiceError("NO_TEXT", "The service answered without a prompt. Try again.", 502);
      return { text: cleaned.slice(0, 2000), model: out.model };
    } catch (err) {
      logFailure(`Enhance prompt · ${service}${model ? ` · ${model}` : ""}`, err);
      throw err;
    }
  });
  handle("darkroom-codex-test", async ({ model }) => {
    try {
      return await services.testCodex(model);
    } catch (err) {
      logFailure(`ChatGPT test${services.codexPath ? ` (${services.codexPath})` : ""}`, err);
      throw err;
    }
  });
  handle("darkroom-log", async () => {
    if (!logFile || !fs.existsSync(logFile)) throw new ServiceError("NO_LOG", "Nothing has failed yet, so there is no log.", 404);
    shell.showItemInFolder(logFile);
    return { path: logFile };
  });
  // Up to five more pictures for Edit. Only their paths come back; they are read, never changed.
  handle("darkroom-pick-references", async () => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const res = await dialog.showOpenDialog(win, {
      title: "Add images to edit with",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "tif", "tiff", "webp", "heic", "heif", "avif", "dng", "nef", "cr2", "cr3", "arw", "raf", "orf", "rw2"] }]
    });
    return res.canceled ? [] : res.filePaths.filter((p) => img.EDITABLE.test(p)).slice(0, MAX_EDIT_IMAGES - 1);
  });
  handle("darkroom-settings", async () => services.status());
  handle("darkroom-settings-update", async (patch) => services.update(patch));
  handle("darkroom-settings-import", async ({ from }) => services.importFrom(from));
  handle("darkroom-refocus", async () => focus.refocusStatus());
  handle("darkroom-refocus-setup", async () => focus.startRefocusSetup(() => send({ type: "refocus", status: focus.refocusStatus() })));
  handle("darkroom-start", async (input) => publicJob(startJob(input)));
  handle("darkroom-jobs", async ({ photoId }) => [...jobs.values()].filter((j) => !photoId || j.photoId === photoId).map(publicJob));
  handle("darkroom-cancel", async ({ jobId }) => {
    const j = jobs.get(jobId);
    if (j && j.status === "running") j.abort.abort();
    return { ok: !!j };
  });
  handle("darkroom-save-next", async ({ versionId }) => saveNext(versionId));
  handle("darkroom-save-as", async ({ versionId }) => {
    const { photo, version } = findVersion(versionId);
    const ext = path.extname(version.path).slice(1);
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const res = await dialog.showSaveDialog(win, {
      title: "Save this version",
      defaultPath: path.join(path.dirname(photo.path), path.basename(version.path)),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
    });
    if (res.canceled || !res.filePath) return { photo: publicPhoto(photo), savedTo: null };
    return saveTo(versionId, res.filePath);
  });
  handle("darkroom-delete-version", async ({ versionId }) => deleteVersion(versionId));
  handle("darkroom-reveal", async ({ path: p }) => {
    const known = [...photos.values()].some((ph) => ph.path === p || ph.versions.some((v) => v.path === p || v.savedTo === p));
    if (!known || !fs.existsSync(p)) throw new ServiceError("MISSING", "That file is not available.", 404);
    shell.showItemInFolder(p);
    return { ok: true };
  });
}

module.exports = { register, TOOLS, PRINT_SIZES };
