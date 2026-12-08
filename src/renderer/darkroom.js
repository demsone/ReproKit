/* Darkroom Retouch: Director's Retouch screen, standalone in ReproKit.
   Loaded before app.js; everything here runs only after app.js has set up its helpers (h, $, state). */

/* ---------- Fixes ---------- */

const DR_SAME = "Saved at the exact pixel size and format of the one it was made from.";
const DR_ADD_NOTE = { label: "Anything to add (optional)", required: false };
const DR_TOOLS = [
  { id: "refocus", group: "Focus & noise", label: "Refocus", button: "Refocus", local: true,
    desc: `For a small focus miss. Runs free on this Mac at full resolution and undoes the blur without redrawing anything, so eyes, faces and patterns cannot change. Subtler than Sharpen, but honest. ${DR_SAME}` },
  { id: "sharpen", group: "Focus & noise", label: "Sharpen", button: "Sharpen", model: true,
    desc: `AI focus restoration through an image service for a clearly blurred shot. The service redraws the photo from a 2048 px copy: stronger, but eyes, faces and fine patterns can change. For a small miss use Refocus. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. focus on the eyes; the background should stay soft" } },
  { id: "denoise", group: "Focus & noise", label: "Denoise", button: "Denoise", model: true,
    desc: `Removes high-ISO noise and blotchy shadows, keeps real texture and a fine natural grain. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. the shadows on the left are the worst" } },
  { id: "dustbuster", group: "Clean up", label: "Dust buster", button: "Dust buster", local: true,
    desc: `Free, on this Mac, at full resolution: finds dust specks, hairs and small scratches on a film or print scan and fills each from its surroundings, grain and all. Nothing is redrawn; edges and real detail are left alone. ${DR_SAME}` },
  { id: "dust", group: "Clean up", label: "Dust & Scratches", button: "Dust & Scratches", model: true,
    desc: `The AI version for heavy damage: removes dust, hairs, lint and scratches, keeps the film grain. Try Dust buster first. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. there is a long scratch across the sky" } },
  { id: "spots", group: "Clean up", label: "Remove Sensor Spots", button: "Sensor Spots", model: true,
    desc: `Finds and removes sensor dust spots (soft dark blobs in skies and plain areas) by itself, no painting needed. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. two spots in the top right of the sky" } },
  { id: "fringe", group: "Clean up", label: "Fix Fringing", button: "Fix Fringing", model: true,
    desc: `Removes purple and green fringes (chromatic aberration) on high-contrast edges. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. on the branches against the sky" } },
  { id: "mask", group: "Clean up", label: "Paint & Fix", button: "Paint & Fix", model: true,
    desc: "Paint over the area to change, then say what to do there. Only the painted area changes. Uses Venice or ChatGPT (Venice keeps the rest more exactly).",
    note: { label: "What to do in the painted area", placeholder: "e.g. remove the sensor spot; remove the power line", required: true } },
  { id: "tones", group: "Tone & look", label: "Recover Highlights / Shadows", button: "Highlights / Shadows", model: true,
    desc: `Brings back detail in blown highlights and blocked shadows, like careful dodging and burning. No HDR look; the mood stays. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. mostly the sky; keep the shadows deep" } },
  { id: "straighten", group: "Tone & look", label: "Straighten / Perspective", button: "Straighten", model: true,
    desc: `Levels a tilted horizon and stands leaning buildings upright, cropping only what the correction needs. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. the horizon tilts down to the right" } },
  { id: "restore", group: "Tone & look", label: "Restore Old Photo", button: "Restore Old Photo", model: true,
    desc: `For faded, cracked or stained prints and scans: repairs damage and the colour shift of age, keeps the character. Never colourises. ${DR_SAME}`,
    note: { ...DR_ADD_NOTE, placeholder: "e.g. a crease runs across the bottom left corner" } },
  { id: "grain", group: "Tone & look", label: "Grain & film", button: "Grain & film", local: true,
    desc: `Free, on this Mac: a film stock's colour and contrast with real-looking grain, halation and vignette. ${DR_SAME}` },
  { id: "fix", group: "Your words", label: "Fix", button: "Fix…", model: true,
    desc: `Describe one fix in plain words. Everything else in the photograph stays as it is. ${DR_SAME}`,
    note: { label: "What to fix", placeholder: "e.g. remove the exit sign above the door", required: true } },
  { id: "edit", group: "Your words", label: "Edit", button: "Edit…", model: true, refs: true,
    desc: "Edit the photo with one prompt, in your own words. Add up to five more images (six in all) to repaint it with them: image 1 is this photo, the others are references, e.g. a sky, a garment, a texture. Venice (any edit model) or ChatGPT. Saved at this photo's pixel size and format.",
    note: { label: "Prompt", placeholder: "e.g. replace the sky with the sky from image 2; make it dusk", required: true } },
  { id: "upscale", group: "Size & output", label: "Upscale 2×", button: "Upscale 2×", scale: 2, desc: "AI upscale to twice the pixel size. This Mac (free): Real-ESRGAN at full resolution, a few minutes for a large photo; like any AI upscaler it invents some fine texture. Venice works from a 2048 px copy, so it suits small files." },
  { id: "upscale", group: "Size & output", label: "Upscale 4×", button: "Upscale 4×", scale: 4, desc: "AI upscale to four times the pixel size. This Mac (free): Real-ESRGAN at full resolution, for photos up to 4096 px on the long side (the result can be at most 16384 px). Venice works from a 1024 px copy." },
  { id: "print", group: "Size & output", label: "Print Ready", button: "Print Ready",
    desc: "The exact pixel size for a print at 300 ppi, with 300 ppi written into the file. Large photos are resized on this Mac (free); a small one is first enlarged 2× with AI: free on this Mac once Upscale is set up, otherwise with Venice." },
  { id: "background", group: "Size & output", label: "Remove Background", button: "Remove Background", desc: "Cuts the subject out onto a transparent background (PNG). Uses Venice." }
];
const DR_GROUPS = [...new Set(DR_TOOLS.map((t) => t.group))];
const drToolKey = (t) => (t.scale ? `${t.id}-${t.scale}` : t.id);
const DR_VERSION_LABEL = {
  refocus: "Refocused", dustbuster: "Dust busted", grain: "Film look", sharpen: "Sharpened", denoise: "Denoised", dust: "Dust cleaned", spots: "Spots removed",
  fringe: "Fringing fixed", tones: "Tones recovered", straighten: "Straightened", restore: "Restored", fix: "Fixed", edit: "Edited", mask: "Painted fix",
  upscale: "Upscaled", print: "Print ready", background: "No background"
};
const drVersionLabel = (v) => (v.tool === "upscale" ? `Upscaled ${v.scale || 2}×` : v.tool === "print" ? `Print ready · ${String(v.model).split(" at ")[0]}` : v.tool === "grain" ? `Film · ${v.model}` : DR_VERSION_LABEL[v.tool] || v.tool);

// Remembered choices: kept in memory first (so a choice always sticks), and in localStorage between launches.
const drMemory = new Map();
function drRemember(key, value) {
  if (value === undefined) {
    if (drMemory.has(key)) return drMemory.get(key);
    try {
      return localStorage.getItem(`retouch.${key}`) || "";
    } catch {
      return "";
    }
  }
  drMemory.set(key, value);
  try {
    localStorage.setItem(`retouch.${key}`, value);
  } catch {
    /* storage unavailable */
  }
  return "";
}

const dr = {
  photos: new Map(), // file path → photo from the main process
  errors: new Map(), // file path → why it could not open
  current: "",
  selected: new Map(), // photo id → version id or "original"
  toolKey: drRemember("tool") || "refocus",
  mode: "view",
  strokes: [],
  brush: 40,
  services: null,
  settings: null,
  refocus: null,
  printSizes: [],
  jobs: new Map(),
  refs: new Map(), // photo id → extra image paths for Edit (image 1 is always the photo)
  codexTest: null, // { ok, text } from the last Test ChatGPT
  editingCustom: "", // id of the own service being edited in the form, or ""
  writers: null, // text services that can enhance a prompt
  enhancing: false,
  enhanceUndo: null, // the prompt before the last enhance
  enhanceNote: "",
  dismissed: new Set(),
  notice: "",
  loaded: false,
  servicesKey: "",
  modelsKey: ""
};

const drFormatUsd = (v) => (v == null ? "" : v < 0.01 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`);
const drTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

async function drCall(channel, payload) {
  const res = await window.reprokit.darkroom(channel, payload);
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

/* ---------- Session ---------- */

async function drLoadOnce() {
  if (dr.loaded) return;
  dr.loaded = true;
  const [settings, refocus, tools] = await Promise.all([drCall("settings").catch(() => null), drCall("refocus").catch(() => null), drCall("tools").catch(() => ({ printSizes: [] }))]);
  dr.settings = settings;
  dr.refocus = refocus;
  dr.upscale = await drCall("upscale").catch(() => null);
  dr.printSizes = tools.printSizes;
  drLoadServices();
}

async function drLoadServices() {
  try {
    dr.services = await drCall("services");
  } catch (error) {
    dr.services = [];
    dr.notice = error.message;
  }
  try {
    dr.writers = await drCall("writers");
  } catch {
    dr.writers = [];
  }
  if (state.activeTool === "editor") renderTicket();
}

async function drOpen(paths) {
  drLoadOnce();
  const todo = paths.filter((p) => !dr.photos.has(p));
  if (!todo.length) return;
  todo.forEach((p) => dr.errors.delete(p));
  setStatusText(`Opening ${plural(todo.length, "photo")}…`);
  try {
    const { photos, errors } = await drCall("open", { paths: todo });
    photos.forEach((photo) => dr.photos.set(photo.path, photo));
    errors.forEach((item) => dr.errors.set(item.path, item.error));
    if (!dr.current || !state.files.includes(dr.current)) dr.current = photos[0]?.path || todo[0];
    setStatusText(errors.length ? `${plural(errors.length, "photo")} could not open` : `${plural(photos.length, "photo")} open`);
  } catch (error) {
    todo.forEach((p) => dr.errors.set(p, error.message));
  }
  render();
}

function drForget(paths) {
  for (const p of paths) {
    const photo = dr.photos.get(p);
    if (photo) drCall("close", { id: photo.id }).catch(() => {});
    dr.photos.delete(p);
    dr.errors.delete(p);
  }
  if (!state.files.includes(dr.current)) dr.current = state.files[0] || "";
}

function drPhoto() {
  if (!state.files.includes(dr.current)) dr.current = state.files[0] || "";
  return dr.photos.get(dr.current) || null;
}

function drTool() {
  return DR_TOOLS.find((t) => drToolKey(t) === dr.toolKey) || DR_TOOLS[0];
}

function drCurrent(photo = drPhoto()) {
  if (!photo) return {};
  const key = dr.selected.get(photo.id) || "original";
  const version = photo.versions.find((v) => v.id === key) || null;
  const parent = version ? photo.versions.find((v) => v.id === version.parentId) || null : null;
  return {
    version,
    parent,
    label: version ? drVersionLabel(version) : "Original",
    view: version ? version.view : photo.view,
    beforeView: version ? (parent ? parent.view : photo.view) : null,
    beforeLabel: parent ? drVersionLabel(parent) : "Original",
    size: version ? version.savedSize : photo.size
  };
}

function drUsable(tool = drTool()) {
  return (dr.services || []).filter((s) => s.tools.includes(tool.id) && !s.error);
}

// Services that could do this fix but are not ready, with the reason (shown, never hidden).
function drNotReady(tool = drTool()) {
  const all = (dr.services || []).filter((s) => s.error);
  if (tool.local || tool.id === "print") return [];
  if (tool.id === "background") return all.filter((s) => s.kind === "venice");
  if (tool.id === "upscale") return all.filter((s) => s.kind === "venice");
  if (tool.id === "mask") return all.filter((s) => s.kind === "venice" || s.kind === "codex");
  return all;
}

function drChosen(tool = drTool()) {
  const usable = drUsable(tool);
  const svc = usable.find((s) => s.id === drRemember("service")) || usable[0] || null;
  const models = svc?.models || [];
  const remembered = svc ? drRemember(`model.${svc.id}`) || drRemember("model") : "";
  const model = models.find((m) => m.id === remembered) || models.find((m) => m.id === svc?.defaultModel) || models[0] || null;
  return { usable, svc, model };
}

function drRefs(photo = drPhoto()) {
  return (photo && dr.refs.get(photo.id)) || [];
}

const drMaxImages = (model) => Math.max(1, Math.min(6, model?.maxImages || 6));

function drPrice(tool = drTool()) {
  if (tool.id === "print") return "";
  if (tool.local) return "free";
  const { svc, model } = drChosen(tool);
  if (!svc) return "";
  if (svc.kind === "codex") return "ChatGPT plan";
  if (svc.kind === "mac") return "free";
  if (tool.id === "upscale") return drFormatUsd(svc.upscalePrice?.[tool.scale || 2] ?? null);
  if (tool.id === "background") return "";
  if (model?.included) return "included";
  return drFormatUsd(model?.price ?? null);
}

function drRunning(photo = drPhoto()) {
  return [...dr.jobs.values()].filter((j) => j.status === "running" && (!photo || j.photoId === photo.id));
}

window.reprokit.onDarkroomEvent((event) => {
  if (event.type === "job") {
    dr.jobs.set(event.job.id, event.job);
    if (event.job.status === "failed") setStatusText(`${event.job.label} failed`);
  }
  if (event.type === "photo") {
    dr.photos.set(event.photo.path, event.photo);
    if (event.versionId) {
      dr.selected.set(event.photo.id, event.versionId);
      if (dr.current === event.photo.path) {
        dr.mode = drTool().id === "mask" ? "mask" : "compare";
        dr.notice = "New version ready. Drag the divider to compare.";
      }
      setStatusText(`New version of ${event.photo.filename}`);
    }
  }
  if (event.type === "refocus") dr.refocus = event.status;
  if (event.type === "upscale") dr.upscale = event.status;
  if (state.activeTool === "editor") render();
});

/* ---------- Loupe (Director's ZoomStage) ---------- */
// Scroll to zoom where the pointer is, drag to move, keyboard zoom steps, and a before/after split
// that stays locked to the same spot at any zoom. 100% is one photo pixel per screen pixel (Retina
// aware). Zoom and position are kept when you switch versions, so the same spot can be compared.

const LOUPE_STEPS = [12.5, 25, 33.3, 50, 66.7, 100, 150, 200, 300, 400, 800, 1600];
const LOUPE_MAX = 1600;

const loupe = {
  built: false,
  vp: { w: 0, h: 0 },
  dims: null,
  z: { s: 1, tx: 0, ty: 0, fit: true },
  split: 0.5,
  flip: false,
  mouse: null,
  space: false,
  drag: null,
  dividerDrag: false,
  drawing: false,
  afterSrc: "",
  beforeSrc: "",
  maskSize: null
};

function drawStrokes(ctx, strokes, colour) {
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.lineWidth = s.size;
    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0][0], s.points[0][1], s.size / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
}

const loupeDpr = () => window.devicePixelRatio || 1;
const loupeFit = (v = loupe.vp, d = loupe.dims) => (d && v.w ? Math.min(v.w / d.w, v.h / d.h) : 1);

function loupeClamp(s, tx, ty, v = loupe.vp, d = loupe.dims) {
  if (!d) return { tx, ty };
  const w = d.w * s;
  const hh = d.h * s;
  return {
    tx: w <= v.w ? (v.w - w) / 2 : Math.min(0, Math.max(v.w - w, tx)),
    ty: hh <= v.h ? (v.h - hh) / 2 : Math.min(0, Math.max(v.h - hh, ty))
  };
}

function loupeFitNow() {
  const s = loupeFit();
  loupe.z = { s, ...loupeClamp(s, 0, 0), fit: true };
  loupeApply();
}

function loupeZoomAt(s1, px, py) {
  const cur = loupe.z;
  const minS = Math.min(loupeFit(), 0.05);
  const s = Math.max(minS, Math.min(LOUPE_MAX / 100 / loupeDpr(), s1));
  const x = px ?? loupe.vp.w / 2;
  const y = py ?? loupe.vp.h / 2;
  const tx = x - ((x - cur.tx) * s) / cur.s;
  const ty = y - ((y - cur.ty) * s) / cur.s;
  loupe.z = { s, ...loupeClamp(s, tx, ty), fit: false };
  loupeApply();
}

const loupeToPct = (p, px, py) => loupeZoomAt(p / 100 / loupeDpr(), px, py);

function loupeStep(dir) {
  const cur = loupe.z.s * loupeDpr() * 100;
  const fitPct = loupeFit() * loupeDpr() * 100;
  const m = loupe.mouse;
  if (dir > 0) {
    const next = LOUPE_STEPS.find((p) => p > cur + 0.5);
    if (next) loupeToPct(next, m?.x, m?.y);
  } else {
    const prev = [...LOUPE_STEPS].reverse().find((p) => p < cur - 0.5);
    if (!prev || prev <= fitPct) loupeFitNow();
    else loupeToPct(prev, m?.x, m?.y);
  }
}

function loupeToggle100() {
  if (loupe.z.fit) loupeToPct(100, loupe.mouse?.x, loupe.mouse?.y);
  else loupeFitNow();
}

function loupeBuild() {
  if (loupe.built) return;
  loupe.built = true;
  const view = $("#zsView");
  const afterImg = $("#zsAfter");
  const beforeImg = $("#zsBefore");

  new ResizeObserver(() => {
    loupe.vp = { w: view.clientWidth, h: view.clientHeight };
    if (loupe.z.fit) loupeFitNow();
    else {
      loupe.z = { ...loupe.z, ...loupeClamp(loupe.z.s, loupe.z.tx, loupe.z.ty) };
      loupeApply();
    }
  }).observe(view);

  afterImg.addEventListener("load", () => {
    $("#zsLoading").hidden = true;
    const w = afterImg.naturalWidth;
    const hh = afterImg.naturalHeight;
    const d = loupe.dims;
    if (d && d.w === w && d.h === hh) return loupeApply();
    loupe.dims = { w, h: hh };
    if (!d || loupe.z.fit) loupeFitNow();
    else {
      const s = (loupe.z.s * d.w) / w;
      loupe.z = { s, ...loupeClamp(s, loupe.z.tx, loupe.z.ty), fit: false };
      loupeApply();
    }
    drSyncMaskCanvas();
  });
  afterImg.addEventListener("error", () => {
    $("#zsLoading").hidden = false;
    $("#zsLoading").textContent = "This picture cannot be shown.";
  });

  view.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022));
    const s1 = loupe.z.s * f;
    if (s1 <= loupeFit() && f < 1) return loupeFitNow();
    loupeZoomAt(s1, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  view.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (dr.mode === "mask" && !loupe.space && e.button === 0 && e.target.id === "zsMask") return drPaintStart(e);
    view.setPointerCapture(e.pointerId);
    loupe.drag = { x: e.clientX, y: e.clientY, tx: loupe.z.tx, ty: loupe.z.ty };
    view.classList.add("grabbing");
  });
  view.addEventListener("pointermove", (e) => {
    const r = view.getBoundingClientRect();
    loupe.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (loupe.drawing) return drPaintMove(e);
    const d = loupe.drag;
    if (!d) return;
    loupe.z = { ...loupe.z, ...loupeClamp(loupe.z.s, d.tx + e.clientX - d.x, d.ty + e.clientY - d.y) };
    loupeApply();
  });
  const end = () => {
    loupe.drag = null;
    loupe.drawing = false;
    view.classList.remove("grabbing");
  };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointercancel", end);
  view.addEventListener("pointerleave", () => {
    loupe.mouse = null;
  });
  view.addEventListener("dblclick", (e) => {
    if (dr.mode === "mask") return;
    const r = view.getBoundingClientRect();
    if (loupe.z.fit) loupeToPct(100, e.clientX - r.left, e.clientY - r.top);
    else loupeFitNow();
  });

  const divider = $("#zsDivider");
  divider.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    divider.setPointerCapture(e.pointerId);
    loupe.dividerDrag = true;
  });
  divider.addEventListener("pointermove", (e) => {
    if (!loupe.dividerDrag) return;
    const r = view.getBoundingClientRect();
    loupe.split = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    loupeApply();
  });
  divider.addEventListener("pointerup", () => {
    loupe.dividerDrag = false;
  });

  $("#zsOut").addEventListener("click", () => loupeStep(-1));
  $("#zsIn").addEventListener("click", () => loupeStep(1));
  $("#zsFit").addEventListener("click", () => loupeFitNow());
  $("#zs50").addEventListener("click", () => loupeToPct(50));
  $("#zs100").addEventListener("click", () => loupeToPct(100));
  $("#zs200").addEventListener("click", () => loupeToPct(200));

  window.addEventListener("keydown", (e) => {
    if (state.activeTool !== "editor" || !drPhoto()) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const byCode = { Equal: "=", NumpadAdd: "+", Minus: "-", NumpadSubtract: "-", Digit0: "0", Numpad0: "0", Digit1: "1", Numpad1: "1", Digit2: "2", Digit5: "5", KeyZ: "z", Backslash: "\\", Space: " " };
    const k = byCode[e.code] || e.key;
    let done = true;
    if (k === "=" || k === "+") loupeStep(1);
    else if (k === "-" || k === "_") loupeStep(-1);
    else if (k === "0") loupeFitNow();
    else if (k === "1") loupeToPct(100, loupe.mouse?.x, loupe.mouse?.y);
    else if (k === "2") loupeToPct(200, loupe.mouse?.x, loupe.mouse?.y);
    else if (k === "5") loupeToPct(50, loupe.mouse?.x, loupe.mouse?.y);
    else if (k === "z" || k === "Z") loupeToggle100();
    else if (k === "\\" && loupe.beforeSrc) {
      loupe.flip = !loupe.flip;
      loupeApply();
    } else if (k.startsWith("Arrow") && !loupe.z.fit) {
      const d = e.shiftKey ? 400 : 120;
      const dx = k === "ArrowLeft" ? d : k === "ArrowRight" ? -d : 0;
      const dy = k === "ArrowUp" ? d : k === "ArrowDown" ? -d : 0;
      loupe.z = { ...loupe.z, ...loupeClamp(loupe.z.s, loupe.z.tx + dx, loupe.z.ty + dy) };
      loupeApply();
    } else if (k === " ") {
      loupe.space = true;
      $("#zsView").classList.add("panning");
    } else done = false;
    if (done) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === " ") {
      loupe.space = false;
      $("#zsView").classList.remove("panning");
    }
  });
}

function loupeApply() {
  const d = loupe.dims || { w: 1, h: 1 };
  const z = loupe.z;
  const canvas = $("#zsCanvas");
  canvas.style.width = `${d.w}px`;
  canvas.style.height = `${d.h}px`;
  canvas.style.transform = `translate(${z.tx}px, ${z.ty}px) scale(${z.s})`;
  canvas.style.visibility = loupe.dims ? "visible" : "hidden";
  const hasBefore = Boolean(loupe.beforeSrc);
  const compare = dr.mode === "compare" && hasBefore && !loupe.flip;
  const beforeOnly = hasBefore && loupe.flip && dr.mode !== "mask";
  $("#zsBeforeLayer").hidden = !(compare || beforeOnly);
  const afterLayer = $("#zsAfterLayer");
  afterLayer.hidden = beforeOnly;
  const clipX = Math.max(0, Math.min(d.w, (loupe.split * loupe.vp.w - z.tx) / z.s));
  afterLayer.style.clipPath = compare ? `inset(0 0 0 ${clipX}px)` : "";
  $("#zsMask").hidden = !(dr.mode === "mask" && !beforeOnly);
  $("#zsDivider").hidden = !compare;
  $("#zsDivider").style.left = `${loupe.split * 100}%`;
  $("#zsTagLeft").hidden = !(compare || beforeOnly);
  $("#zsTagRight").hidden = !compare;
  const cur = drCurrent();
  $("#zsTagLeft").textContent = beforeOnly ? `${cur.beforeLabel} · press \\ for ${String(cur.label).toLowerCase()}` : cur.beforeLabel || "Before";
  $("#zsTagRight").textContent = cur.label || "After";
  const pct = z.s * loupeDpr() * 100;
  $("#zsPct").textContent = z.fit ? `Fit · ${Math.round(pct)}%` : `${pct < 100 ? pct.toFixed(pct < 20 ? 1 : 0) : Math.round(pct)}%`;
  $("#zsFit").classList.toggle("on", z.fit);
  $("#zs50").classList.toggle("on", !z.fit && Math.abs(pct - 50) < 0.5);
  $("#zs100").classList.toggle("on", !z.fit && Math.abs(pct - 100) < 0.5);
  $("#zs200").classList.toggle("on", !z.fit && Math.abs(pct - 200) < 0.5);
  $("#zsHint").textContent = `Scroll to zoom · drag to move · Z 100% · + − 0${hasBefore ? " · \\ before" : ""}${dr.mode === "mask" ? " · hold Space to move" : ""}`;
}

function loupeShow(afterSrc, beforeSrc) {
  loupeBuild();
  if (afterSrc !== loupe.afterSrc) {
    loupe.afterSrc = afterSrc;
    $("#zsLoading").hidden = false;
    $("#zsLoading").textContent = "Loading full size…";
    $("#zsAfter").src = afterSrc ? fileUrl(afterSrc) : "";
  }
  if (beforeSrc !== loupe.beforeSrc) {
    loupe.beforeSrc = beforeSrc || "";
    $("#zsBefore").src = beforeSrc ? fileUrl(beforeSrc) : "";
  }
  if (!beforeSrc) loupe.flip = false;
  loupeApply();
}

/* ---------- Paint & Fix mask ---------- */

// The mask is painted at (at most) the size of the copy the service sees: white = change.
function drSyncMaskCanvas() {
  const c = $("#zsMask");
  const d = loupe.dims;
  if (!c || !d) return;
  const f = Math.min(1, 2048 / Math.max(d.w, d.h));
  const w = Math.round(d.w * f);
  const hh = Math.round(d.h * f);
  if (c.width !== w || c.height !== hh) {
    c.width = w;
    c.height = hh;
  }
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  drawStrokes(ctx, dr.strokes, "rgba(194, 75, 62, 0.6)");
}

function drPoint(e) {
  const c = $("#zsMask");
  const r = c.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
}

function drPaintStart(e) {
  const c = $("#zsMask");
  e.stopPropagation();
  $("#zsView").setPointerCapture(e.pointerId);
  loupe.drawing = true;
  const ratio = c.width / c.getBoundingClientRect().width;
  dr.strokes.push({ size: dr.brush * ratio, points: [drPoint(e)] });
  drSyncMaskCanvas();
}

function drPaintMove(e) {
  const last = dr.strokes[dr.strokes.length - 1];
  if (!last) return;
  last.points.push(drPoint(e));
  drSyncMaskCanvas();
  renderEditorTicket();
}

function drMaskPng() {
  const src = $("#zsMask");
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  drawStrokes(ctx, dr.strokes, "#fff");
  return c.toDataURL("image/png");
}

/* ---------- Stage ---------- */

function renderEditor() {
  const photo = drPhoto();
  const tabs = $("#edPhotos");
  tabs.hidden = state.files.length < 2;
  tabs.replaceChildren(
    ...state.files.map((filePath) => {
      const p = dr.photos.get(filePath);
      const running = p ? drRunning(p).length : 0;
      return h(
        "button",
        { class: `ed-photo${filePath === dr.current ? " active" : ""}`, type: "button", title: filePath, onclick: () => drChoosePhoto(filePath) },
        p ? h("img", { src: fileUrl(p.thumb), alt: "" }) : h("span", { class: "ed-photo-blank" }, extension(filePath).slice(0, 4)),
        h("span", { class: "ed-photo-name" }, basename(filePath)),
        running ? h("span", { class: "ed-spin", "aria-label": "Working" }) : p?.versions.length ? h("span", { class: "ed-photo-count" }, String(p.versions.length)) : null
      );
    })
  );

  const empty = $("#edEmpty");
  const work = $("#edWork");
  if (!photo) {
    work.hidden = true;
    empty.hidden = false;
    const error = dr.errors.get(dr.current);
    empty.textContent = error ? `${basename(dr.current)}: ${error}` : "Opening the photo…";
    return;
  }
  work.hidden = false;
  empty.hidden = true;
  const cur = drCurrent(photo);
  if (!cur.version && dr.mode === "compare") dr.mode = "view";
  if (drTool().id === "mask") dr.mode = "mask";
  else if (dr.mode === "mask") dr.mode = "view";
  $("#edSource").textContent = `${cur.label} · ${cur.size}${cur.version?.missing ? " · file missing" : ""}`;
  $("#edSingle").classList.toggle("on", dr.mode === "view");
  $("#edCompare").classList.toggle("on", dr.mode === "compare");
  $("#edSingle").disabled = drTool().id === "mask";
  $("#edCompare").disabled = !cur.version || drTool().id === "mask";
  loupeShow(cur.view, cur.beforeView);
  drSyncMaskCanvas();

  const key = dr.selected.get(photo.id) || "original";
  const thumbs = [{ key: "original", thumb: photo.thumb, label: "Original", sub: photo.filename }, ...photo.versions.map((v) => ({ key: v.id, thumb: v.thumb, label: drVersionLabel(v), sub: `${drTime(v.createdAt)}${v.savedTo ? " · saved" : ""}` }))];
  $("#edStrip").replaceChildren(
    ...thumbs.map((t) =>
      h(
        "button",
        { class: `ed-thumb${key === t.key ? " active" : ""}`, type: "button", role: "option", "aria-selected": String(key === t.key), onclick: () => drSelect(t.key) },
        h("span", { class: "ed-thumb-img" }, h("img", { src: fileUrl(t.thumb), alt: "", loading: "lazy" })),
        h("span", { class: "ed-thumb-label" }, t.label),
        h("span", { class: "ed-thumb-sub" }, t.sub)
      )
    ),
    ...drRunning(photo).map((j) => h("div", { class: "ed-thumb working" }, h("span", { class: "ed-thumb-img" }, h("span", { class: "ed-spin" })), h("span", { class: "ed-thumb-label" }, `${j.label}…`)))
  );
}

function drChoosePhoto(filePath) {
  dr.current = filePath;
  dr.strokes = [];
  dr.notice = "";
  render();
}

function drSelect(key) {
  const photo = drPhoto();
  if (!photo) return;
  dr.selected.set(photo.id, key);
  if (key === "original" && dr.mode === "compare") dr.mode = "view";
  dr.notice = "";
  render();
}

function drChooseTool(key) {
  dr.toolKey = key;
  drRemember("tool", key);
  dr.notice = "";
  dr.enhanceUndo = null;
  dr.enhanceNote = "";
  render();
}

/* ---------- Ticket ---------- */

// Note: a <select> fires "input" before "change", and app.js re-renders the ticket on every "input".
// The selects filled here therefore save the choice on "input", before that re-render runs.
function drFillSelect(select, options, value) {
  const key = JSON.stringify(options);
  if (select.dataset.key !== key) {
    select.replaceChildren(...options.map((o) => h("option", o.disabled ? { value: o.value, disabled: "" } : { value: o.value }, o.label)));
    select.dataset.key = key;
  }
  if (value != null) select.value = value;
}

function renderEditorTicket() {
  const photo = drPhoto();
  const tool = drTool();
  const cur = drCurrent(photo);

  const groups = $("#edTools");
  if (!groups.childElementCount) {
    groups.replaceChildren(
      ...DR_GROUPS.map((g) =>
        h(
          "div",
          { class: "ed-group" },
          h("span", { class: "label" }, g),
          h("div", { class: "ed-tool-row" }, ...DR_TOOLS.filter((t) => t.group === g).map((t) => h("button", { class: "ed-tool", type: "button", "data-key": drToolKey(t), onclick: () => drChooseTool(drToolKey(t)) }, t.button, t.local ? h("i", { class: "ed-free" }, "free") : null)))
        )
      )
    );
  }
  groups.querySelectorAll(".ed-tool").forEach((b) => b.classList.toggle("on", b.dataset.key === dr.toolKey));
  $("#edToolHead").textContent = tool.label;
  $("#edToolDesc").textContent = tool.desc;

  // Tool options
  const isPrint = tool.id === "print";
  $("#edPrintField").hidden = !isPrint;
  if (isPrint) drFillSelect($("#edPrintSize"), dr.printSizes.map((s) => ({ value: s.id, label: `${s.label} · ${s.pixels} px long side` })), drRemember("printSize") || "A3");
  const rf = dr.refocus;
  const refocusReady = Boolean(rf?.ready);
  $("#edRefocusFields").hidden = !(tool.id === "refocus" && refocusReady);
  $("#edRefocusSetup").hidden = !(tool.id === "refocus" && rf && !refocusReady);
  if (tool.id === "refocus" && rf && !refocusReady) {
    $("#edRefocusText").textContent = !rf.supported
      ? "Refocus runs on a Mac (Apple silicon GPU)."
      : rf.setup.running
        ? `Setting up Refocus: ${rf.setup.step}…`
        : `Refocus needs a one-time setup: the model (${rf.downloadMb} MB, from its authors' GitHub) and PyTorch${rf.python ? " (already installed)" : " (about 400 MB)"}. After that it works offline. If Director has set it up on this Mac, ReproKit uses that.`;
    $("#edRefocusError").hidden = !rf.setup.error;
    $("#edRefocusError").textContent = rf.setup.error || "";
    $("#edRefocusButton").hidden = rf.setup.running || !rf.supported;
  }
  if (tool.id === "refocus" && refocusReady) $("#edRefocusFrom").textContent = rf.from === "Director" ? "Using Director's Refocus setup." : "";
  // Free upscaler on this Mac
  const upSvc = tool.id === "upscale" ? drChosen(tool).svc : null;
  const us = dr.upscale;
  const upLocal = upSvc?.kind === "mac";
  const upReady = Boolean(us?.ready?.[tool.scale || 2]);
  $("#edUpscaleFields").hidden = !(upLocal && upReady);
  $("#edUpscaleSetup").hidden = !(upLocal && us && !upReady);
  if (upLocal && us && !upReady) {
    $("#edUpscaleText").textContent = us.setup.running
      ? `Setting up free upscaling: ${us.setup.step}…`
      : `The free ${tool.scale || 2}× upscaler needs a one-time setup: the Real-ESRGAN model (${us.downloadMb} MB, from its authors' GitHub)${us.python ? "" : " and PyTorch (about 400 MB)"}. ${us.python ? "It uses the Python that Refocus already set up. " : ""}After that it works offline.`;
    $("#edUpscaleError").hidden = !us.setup.error;
    $("#edUpscaleError").textContent = us.setup.error || "";
    $("#edUpscaleButton").hidden = us.setup.running;
  }
  $("#edDustFields").hidden = tool.id !== "dustbuster";
  $("#edGrainFields").hidden = tool.id !== "grain";
  $("#edMaskFields").hidden = tool.id !== "mask";
  $("#edUndo").disabled = !dr.strokes.length;
  $("#edClear").disabled = !dr.strokes.length;
  $("#edNoteField").hidden = !tool.note;

  // Enhance prompt (Venice or ChatGPT rewrites the words; the photo is not sent)
  $("#edEnhanceField").hidden = !(tool.note && !tool.local);
  if (tool.note && !tool.local) {
    const writers = (dr.writers || []).filter((w) => !w.error);
    const writer = writers.find((w) => w.id === drRemember("writer")) || writers.find((w) => w.id === "codex") || writers[0] || null;
    drFillSelect($("#edWriter"), writers.length ? writers.map((w) => ({ value: w.id, label: w.name })) : [{ value: "", label: dr.writers ? "No service ready" : "Loading…" }], writer?.id || "");
    $("#edWriter").disabled = !writers.length || dr.enhancing;
    const models = writer?.models || [];
    const wm = models.find((m) => m.id === drRemember(`writerModel.${writer?.id}`)) || models.find((m) => m.id === writer?.defaultModel) || models[0] || null;
    drFillSelect($("#edWriterModel"), models.length ? models.map((m) => ({ value: m.id, label: m.name })) : [{ value: "", label: "—" }], wm?.id || "");
    $("#edWriterModel").disabled = !models.length || dr.enhancing;
    $("#edEnhance").disabled = !writer || dr.enhancing;
    $("#edEnhance").textContent = dr.enhancing ? "Enhancing…" : "Enhance prompt";
    $("#edEnhanceUndo").hidden = dr.enhanceUndo == null || dr.enhancing;
    const down = (dr.writers || []).filter((w) => w.error);
    $("#edEnhanceHelp").textContent = dr.enhanceNote || (!writers.length && dr.writers ? `To enhance a prompt, set up Venice or ChatGPT under Image services. ${down.map((w) => `${w.name}: ${w.error}`).join(" ")}` : "Rewrites your words into a clearer prompt. Only the text is sent, not the photo.");
    $("#edEnhanceHelp").classList.toggle("ed-error", Boolean(dr.enhanceNote && dr.enhanceNote.startsWith("Could not")));
  }
  if (tool.note) {
    $("#edNoteLabel").textContent = tool.note.label;
    $("#edNote").placeholder = tool.note.placeholder;
  }

  // Service and model
  const showService = !tool.local && !isPrint;
  const { usable, svc, model } = drChosen(tool);
  const notReady = drNotReady(tool);
  $("#edServiceField").hidden = !showService;
  if (showService) {
    const options = usable.length ? usable.map((s) => ({ value: s.id, label: s.name })) : [{ value: "", label: dr.services ? "No service ready" : "Loading…" }];
    drFillSelect($("#edService"), [...options, ...notReady.map((s) => ({ value: `off:${s.id}`, label: `${s.name} · not ready`, disabled: true }))], svc?.id || "");
    $("#edService").disabled = !usable.length;
  }
  $("#edModelField").hidden = !(showService && tool.model && svc);
  if (showService && tool.model && svc) {
    const many = tool.refs ? (m) => ` · ${m.maxImages > 1 ? `up to ${m.maxImages} images` : "1 image"}` : () => "";
    drFillSelect($("#edModel"), svc.models.map((m) => ({ value: m.id, label: `${m.name}${m.included ? " · included" : m.price != null ? ` · ${drFormatUsd(m.price)}` : ""}${many(m)}` })), model?.id || "");
  }

  // Edit: this photo plus up to five more images
  $("#edRefsField").hidden = !(tool.refs && photo);
  if (tool.refs && photo) {
    const refs = drRefs(photo);
    const max = drMaxImages(svc && model ? model : null);
    const total = 1 + refs.length;
    $("#edRefsCount").textContent = `${total} of ${max}`;
    $("#edRefs").replaceChildren(
      h("li", { class: "base" }, h("span", {}, `${cur.label} (this photo)`)),
      ...refs.map((r, i) =>
        h("li", { class: i + 2 > max ? "over" : "" }, h("span", { title: r }, basename(r)), h("button", { class: "link", type: "button", "aria-label": `Remove ${basename(r)}`, onclick: () => { dr.refs.set(photo.id, refs.filter((x) => x !== r)); renderTicket(); } }, "Remove"))
      )
    );
    $("#edRefsAdd").disabled = total >= 6;
    $("#edRefsClear").hidden = !refs.length;
    $("#edRefsHelp").textContent = total > max
      ? `${model?.name || "This model"} takes ${max === 1 ? "one image" : `up to ${max} images`}. Remove ${total - max}, or choose another model.`
      : refs.length ? "Image 1 is edited; the others are references. Say in the prompt how to use them (\"image 2\", \"image 3\"…)." : "One image: a prompt edit of this photo. Add images to repaint it with them.";
    $("#edRefsHelp").classList.toggle("ed-error", total > max);
  }
  const venice = (dr.services || []).find((s) => s.id === "venice");
  $("#edBalance").hidden = !(showService && svc?.id === "venice" && venice?.balance);
  if (venice?.balance) {
    const b = venice.balance;
    const usd = typeof b.balance === "number" ? b.balance : b.data?.balances?.USD ?? b.balances?.USD ?? b.usd;
    $("#edBalance").textContent = typeof usd === "number" ? `Venice balance ${drFormatUsd(usd)}` : "";
  }
  $("#edServiceHelp").hidden = !(showService && dr.services && (!usable.length || notReady.length));
  $("#edServiceHelp").textContent = [
    !usable.length ? `${tool.id === "background" ? `${tool.label} uses Venice. ` : tool.id === "mask" ? `${tool.label} uses Venice or ChatGPT. ` : ""}No service is ready: set one up under Image services below.` : "",
    ...notReady.map((s) => `${s.name}: ${s.error}`)
  ].filter(Boolean).join(" ");
  $("#edServiceHelp").classList.toggle("ed-error", !usable.length);
  $("#edWorksOn").textContent = photo ? `Works on: ${cur.label}. The result is a new version; nothing is overwritten.` : "";
  $("#edNotice").hidden = !dr.notice;
  $("#edNotice").textContent = dr.notice;

  // Working
  const jobs = photo ? [...dr.jobs.values()].filter((j) => j.photoId === photo.id && (j.status === "running" || (j.status === "failed" && !dr.dismissed.has(j.id)))) : [];
  $("#edJobsSection").hidden = !jobs.length;
  $("#edJobs").replaceChildren(
    ...jobs.map((j) =>
      j.status === "running"
        ? h("div", { class: "ed-job" }, h("span", { class: "ed-spin" }), h("span", {}, `${j.label} · ${j.model || (j.service === "local" ? "this Mac" : j.service)}`), h("button", { class: "btn quiet small", type: "button", onclick: () => drCall("cancel", { jobId: j.id }) }, "Stop"))
        : h("div", { class: "ed-job failed", role: "alert" }, h("span", {}, `${j.label} failed: ${j.error?.message || "unknown error"}`), h("button", { class: "btn quiet small", type: "button", onclick: () => { dr.dismissed.add(j.id); renderTicket(); } }, "OK"))
    )
  );

  // This version
  $("#edVersionSection").hidden = !photo;
  if (photo) {
    const v = cur.version;
    $("#edVersionTitle").textContent = v ? "This version" : "Original";
    const svcName = (id) => (id === "codex" ? "ChatGPT" : id === "venice" ? "Venice" : id === "local" ? "this Mac" : (dr.services || []).find((x) => x.id === id)?.name || "Other service");
    const rows = v
      ? [
          ["Made with", `${DR_VERSION_LABEL[v.tool] || v.tool} · ${svcName(v.service)}${v.model ? ` · ${v.model}` : ""}`],
          ["Made from", cur.parent ? drVersionLabel(cur.parent) : "Original"],
          v.note ? [v.tool === "edit" ? "Prompt" : "Note", v.note] : null,
          v.references?.length ? ["With", v.references.join(", ")] : null,
          ["Size", `${v.savedSize}${v.serviceSize && v.serviceSize !== v.savedSize ? ` (service gave ${v.serviceSize})` : ""}`],
          v.costUsd != null ? ["Cost", drFormatUsd(v.costUsd)] : null,
          v.savedTo ? ["Saved to", tildify(v.savedTo), "mono"] : null
        ]
      : [["File", tildify(photo.path), "mono"], ["Size", photo.size]];
    $("#edInfo").replaceChildren(...rows.filter(Boolean).flatMap(([k, val, cls]) => [h("dt", {}, k), h("dd", { class: cls || "" }, val)]));
    $("#edSaveNext").hidden = !v;
    $("#edSaveNext").textContent = v?.savedTo ? "Save another copy" : "Save next to original";
    $("#edSaveAs").hidden = !v;
    $("#edDelete").hidden = !v;
    $("#edSaveNext").disabled = Boolean(v?.missing);
    $("#edSaveAs").disabled = Boolean(v?.missing);
  }

  // Image services
  const st = dr.settings;
  if (st) {
    $("#edSvcSource").textContent = st.source === "own" ? "Saved in ReproKit." : st.source === "none" ? "Not set up yet." : `Using ${st.sourceName}'s settings on this Mac.`;
    $("#edVeniceState").textContent = st.venice.configured ? `Key saved ${st.venice.keyHint}` : "No key";
    $("#edVeniceRemove").hidden = !st.venice.configured;
    $("#edSafeMode").checked = st.venice.safeMode;
    $("#edCodexState").textContent = st.codex.found ? `Codex found · ${tildify(st.codex.path)}` : "Codex not found on this Mac";
    $("#edCodexState").classList.toggle("ed-error", !st.codex.found);
    drFillSelect($("#edCodexModel"), st.codex.models.map((m) => ({ value: m.id, label: m.name })), st.codex.model);
    if (document.activeElement !== $("#edCodexPath")) $("#edCodexPath").value = st.codex.savedPath || "";
    $("#edCodexTestResult").textContent = dr.codexTest?.text || "";
    $("#edCodexTestResult").classList.toggle("ed-error", dr.codexTest?.ok === false);
    $("#edCodexTestResult").classList.toggle("ed-ok", dr.codexTest?.ok === true);
    $("#edCodexTest").disabled = dr.codexTest?.running === true;
    $("#edImportDirector").disabled = !st.available.director;
    $("#edImportDirector").textContent = st.available.director ? "Copy Director's settings" : "Director: not on this Mac";
    $("#edImportMise").disabled = !st.available.mise;
    $("#edImportMise").textContent = st.available.mise ? "Copy MISE's settings" : "MISE: not on this Mac";
    $("#edCustom").replaceChildren(
      ...(st.custom.length
        ? st.custom.map((c) =>
            h("li", {},
              h("span", { title: c.baseUrl }, `${c.name} · ${c.models.join(", ") || "no models"}${c.keyHint ? ` · key ${c.keyHint}` : " · no key"}`),
              h("button", { class: "link", type: "button", onclick: () => drEditCustom(c.id) }, "Edit"),
              h("button", { class: "link", type: "button", onclick: () => drRemoveCustom(c.id) }, "Remove")))
        : [h("li", {}, h("span", { class: "ed-help" }, "None yet."))])
    );
    $("#edCustomSave").textContent = dr.editingCustom ? "Save changes" : "Add service";
    $("#edCustomCancel").hidden = !dr.editingCustom;
  }
}

function drFootState() {
  const photo = drPhoto();
  const tool = drTool();
  const price = drPrice(tool);
  const { svc } = drChosen(tool);
  const blocked = !photo || photo.missing || (!svc && !tool.local && tool.id !== "print") || (tool.id === "refocus" && !dr.refocus?.ready) || (tool.id === "upscale" && svc?.kind === "mac" && !dr.upscale?.ready?.[tool.scale || 2]);
  const cur = drCurrent(photo);
  const running = drRunning(photo).length;
  return {
    label: `${tool.label}${price ? ` · ${price}` : ""}`,
    disabled: blocked,
    left: photo ? `${cur.label} · ${cur.size}` : state.files.length ? "Opening…" : "No photo open",
    right: running ? `${running} working` : photo ? `${plural(photo.versions.length, "version")}` : "—"
  };
}

async function drRun() {
  const photo = drPhoto();
  const tool = drTool();
  if (!photo) return;
  dr.notice = "";
  const note = $("#edNote").value.trim();
  if (tool.note?.required && !note) {
    dr.notice = `${tool.note.label} first.`;
    return render();
  }
  let mask;
  if (tool.id === "mask") {
    if (!dr.strokes.length) {
      dr.notice = "Paint over the area to fix first.";
      return render();
    }
    mask = drMaskPng();
  }
  if (tool.id === "refocus" && !dr.refocus?.ready) {
    dr.notice = "Set up Refocus first.";
    return render();
  }
  const { svc, model } = drChosen(tool);
  if (!svc && !tool.local && tool.id !== "print") {
    dr.notice = "No image service is ready for this fix. Set one up under Image services.";
    return render();
  }
  if (tool.refs && model && 1 + drRefs(photo).length > drMaxImages(model)) {
    dr.notice = `${model.name} takes ${drMaxImages(model) === 1 ? "one image" : `up to ${drMaxImages(model)} images`}. Remove some, or choose another model.`;
    return render();
  }
  const cur = drCurrent(photo);
  const input = {
    photoId: photo.id,
    versionId: cur.version?.id || null,
    tool: tool.id,
    scale: tool.scale,
    service: tool.local ? "local" : tool.id === "print" ? "auto" : svc.id,
    model: tool.model ? model?.id : undefined,
    note: tool.note ? note : "",
    mask,
    references: tool.refs ? drRefs(photo) : undefined,
    printSize: tool.id === "print" ? $("#edPrintSize").value : undefined,
    grain: tool.id === "upscale" ? Number($("#edUpGrain").value) / 100 : undefined,
    blur: tool.id === "refocus" ? $("#edBlur").value : undefined,
    strength: tool.id === "refocus" ? Number($("#edStrength").value) / 100 : undefined,
    options:
      tool.id === "dustbuster"
        ? { size: $("#edDustSize").value, specks: $("#edDustSpecks").value, strength: Number($("#edDustStrength").value) }
        : tool.id === "grain"
          ? { look: $("#edGrainLook").value, grain: Number($("#edGrainAmount").value), size: Number($("#edGrainSize").value), halation: Number($("#edGrainHalation").value), vignette: Number($("#edGrainVignette").value) }
          : undefined
  };
  try {
    const job = await drCall("start", input);
    dr.jobs.set(job.id, job);
    nextJobNumber();
    if (tool.id === "mask") dr.strokes = [];
    setStatusText(`${job.label}…`);
  } catch (error) {
    dr.notice = error.message;
  }
  render();
}

async function drSettingsCall(channel, payload) {
  try {
    dr.settings = await drCall(channel, payload);
    dr.notice = "";
  } catch (error) {
    dr.notice = error.message;
  }
  await drLoadServices();
  render();
}

// Own services: the list comes from the main process without keys; a key is only ever sent, never read back.
function drCustomPayload(changed) {
  const list = (dr.settings?.custom || []).map((c) => ({ id: c.id, name: c.name, baseUrl: c.baseUrl, models: c.models }));
  return changed(list);
}

function drEditCustom(id) {
  const c = (dr.settings?.custom || []).find((x) => x.id === id);
  if (!c) return;
  dr.editingCustom = id;
  $("#edCustomName").value = c.name;
  $("#edCustomUrl").value = c.baseUrl;
  $("#edCustomKey").value = "";
  $("#edCustomModels").value = c.models.join(", ");
  render();
  $("#edCustomName").focus();
}

function drClearCustomForm() {
  dr.editingCustom = "";
  ["#edCustomName", "#edCustomUrl", "#edCustomKey", "#edCustomModels"].forEach((sel) => {
    $(sel).value = "";
  });
}

function drRemoveCustom(id) {
  const c = (dr.settings?.custom || []).find((x) => x.id === id);
  if (!c || !window.confirm(`Remove ${c.name} and its saved key from ReproKit?`)) return;
  if (dr.editingCustom === id) drClearCustomForm();
  drSettingsCall("settings-update", { custom: drCustomPayload((list) => list.filter((x) => x.id !== id)) });
}

async function drSaveCustom() {
  const entry = {
    id: dr.editingCustom || undefined,
    name: $("#edCustomName").value.trim(),
    baseUrl: $("#edCustomUrl").value.trim(),
    apiKey: $("#edCustomKey").value,
    models: $("#edCustomModels").value
  };
  if (!entry.name || !entry.baseUrl) {
    dr.notice = "Give the service a name and its base URL.";
    return render();
  }
  const custom = drCustomPayload((list) => (entry.id ? list.map((x) => (x.id === entry.id ? entry : x)) : [...list, entry]));
  $("#edCustomKey").value = "";
  try {
    dr.settings = await drCall("settings-update", { custom });
    drClearCustomForm();
    dr.notice = `${entry.name} saved.`;
  } catch (error) {
    dr.notice = error.message;
  }
  await drLoadServices();
  render();
}

async function drEnhancePrompt() {
  const photo = drPhoto();
  const tool = drTool();
  const note = $("#edNote").value.trim();
  if (!note) {
    dr.enhanceNote = "Could not enhance: write a prompt first.";
    return render();
  }
  const service = $("#edWriter").value;
  const model = $("#edWriterModel").value;
  dr.enhancing = true;
  dr.enhanceNote = `Enhancing with ${service === "codex" ? "ChatGPT" : "Venice"}…`;
  render();
  try {
    const r = await drCall("enhance-prompt", { text: note, tool: tool.id, references: tool.refs ? drRefs(photo).length : 0, service, model });
    dr.enhanceUndo = $("#edNote").value;
    $("#edNote").value = r.text;
    dr.enhanceNote = `Enhanced with ${service === "codex" ? "ChatGPT" : "Venice"} · ${r.model}. Edit it as you like.`;
  } catch (error) {
    dr.enhanceNote = `Could not enhance the prompt: ${error.message}`;
  }
  dr.enhancing = false;
  render();
}

async function drTestCodex() {
  dr.codexTest = { running: true, text: "Testing ChatGPT through Codex…" };
  render();
  try {
    const r = await drCall("codex-test", { model: $("#edCodexModel").value });
    dr.codexTest = { ok: true, text: `ChatGPT works: ${r.signedIn}, ${r.version}, ${r.model} answered "${r.reply}" in ${r.seconds} s.` };
  } catch (error) {
    dr.codexTest = { ok: false, text: `ChatGPT test failed: ${error.message}` };
  }
  try {
    dr.settings = await drCall("settings");
  } catch {
    /* keep the last settings */
  }
  await drLoadServices();
  render();
}

function drBindTicket() {
  $("#edSingle").addEventListener("click", () => {
    dr.mode = "view";
    render();
  });
  $("#edCompare").addEventListener("click", () => {
    dr.mode = "compare";
    render();
  });
  $("#edService").addEventListener("input", (e) => {
    drRemember("service", e.target.value);
    renderTicket();
  });
  $("#edModel").addEventListener("input", (e) => {
    const { svc } = drChosen();
    if (svc) drRemember(`model.${svc.id}`, e.target.value);
    drRemember("model", e.target.value);
    renderTicket();
  });
  $("#edRefsAdd").addEventListener("click", async () => {
    const photo = drPhoto();
    if (!photo) return;
    try {
      const picked = await drCall("pick-references");
      const refs = [...drRefs(photo), ...picked.filter((p) => p !== photo.path)];
      const unique = [...new Set(refs)];
      if (unique.length > 5) dr.notice = "Six images at most: this photo and five more. The extra ones were left out.";
      dr.refs.set(photo.id, unique.slice(0, 5));
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edRefsClear").addEventListener("click", () => {
    const photo = drPhoto();
    if (photo) dr.refs.delete(photo.id);
    renderTicket();
  });
  $("#edPrintSize").addEventListener("input", (e) => drRemember("printSize", e.target.value));
  $("#edBrush").addEventListener("input", (e) => {
    dr.brush = Number(e.target.value);
  });
  $("#edUndo").addEventListener("click", () => {
    dr.strokes.pop();
    drSyncMaskCanvas();
    renderTicket();
  });
  $("#edClear").addEventListener("click", () => {
    dr.strokes = [];
    drSyncMaskCanvas();
    renderTicket();
  });
  $("#edUpscaleButton").addEventListener("click", async () => {
    try {
      dr.upscale = await drCall("upscale-setup", { scale: drTool().scale || 2 });
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edRefocusButton").addEventListener("click", async () => {
    try {
      dr.refocus = await drCall("refocus-setup");
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edSaveNext").addEventListener("click", async () => {
    const v = drCurrent().version;
    if (!v) return;
    try {
      const { photo, savedTo } = await drCall("save-next", { versionId: v.id });
      dr.photos.set(photo.path, photo);
      dr.notice = `Saved next to the original: ${basename(savedTo)}`;
      setStatusText(`Saved ${basename(savedTo)}`);
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edSaveAs").addEventListener("click", async () => {
    const v = drCurrent().version;
    if (!v) return;
    try {
      const { photo, savedTo } = await drCall("save-as", { versionId: v.id });
      dr.photos.set(photo.path, photo);
      if (savedTo) {
        dr.notice = `Saved: ${tildify(savedTo)}`;
        setStatusText(`Saved ${basename(savedTo)}`);
      }
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edReveal").addEventListener("click", () => {
    const photo = drPhoto();
    const v = drCurrent().version;
    drCall("reveal", { path: v ? v.savedTo || v.path : photo.path }).catch((error) => {
      dr.notice = error.message;
      render();
    });
  });
  $("#edDelete").addEventListener("click", async () => {
    const v = drCurrent().version;
    if (!v) return;
    if (!window.confirm(`Delete this ${drVersionLabel(v).toLowerCase()} version?${v.savedTo ? " The copy you saved stays." : ""} The original is not touched.`)) return;
    try {
      const photo = await drCall("delete-version", { versionId: v.id });
      dr.photos.set(photo.path, photo);
      dr.selected.set(photo.id, v.parentId || "original");
      dr.mode = "view";
    } catch (error) {
      dr.notice = error.message;
    }
    render();
  });
  $("#edVeniceSave").addEventListener("click", () => {
    const key = $("#edVeniceKey").value.trim();
    if (!key) return;
    $("#edVeniceKey").value = "";
    drSettingsCall("settings-update", { venice: { apiKey: key } });
  });
  $("#edVeniceRemove").addEventListener("click", () => drSettingsCall("settings-update", { venice: { removeKey: true } }));
  $("#edSafeMode").addEventListener("change", (e) => drSettingsCall("settings-update", { venice: { safeMode: e.target.checked } }));
  $("#edCodexModel").addEventListener("input", (e) => drSettingsCall("settings-update", { codex: { model: e.target.value } }));
  $("#edImportDirector").addEventListener("click", () => drSettingsCall("settings-import", { from: "director" }));
  $("#edImportMise").addEventListener("click", () => drSettingsCall("settings-import", { from: "mise" }));
  $("#edRecheck").addEventListener("click", async () => {
    try {
      dr.settings = await drCall("settings");
    } catch {
      /* keep the last settings */
    }
    await drLoadServices();
    render();
  });
  $("#edCodexPathSave").addEventListener("click", () => drSettingsCall("settings-update", { codex: { path: $("#edCodexPath").value.trim() } }));
  $("#edCodexTest").addEventListener("click", drTestCodex);
  $("#edEnhance").addEventListener("click", drEnhancePrompt);
  $("#edEnhanceUndo").addEventListener("click", () => {
    if (dr.enhanceUndo == null) return;
    $("#edNote").value = dr.enhanceUndo;
    dr.enhanceUndo = null;
    dr.enhanceNote = "";
    render();
  });
  $("#edWriter").addEventListener("input", (e) => {
    drRemember("writer", e.target.value);
    dr.enhanceNote = "";
    renderTicket();
  });
  $("#edWriterModel").addEventListener("input", (e) => {
    const w = $("#edWriter").value;
    if (w) drRemember(`writerModel.${w}`, e.target.value);
    renderTicket();
  });
  $("#edLog").addEventListener("click", () => drCall("log").catch((error) => {
    dr.notice = error.message;
    render();
  }));
  $("#edCustomSave").addEventListener("click", drSaveCustom);
  $("#edCustomCancel").addEventListener("click", () => {
    drClearCustomForm();
    render();
  });
}
