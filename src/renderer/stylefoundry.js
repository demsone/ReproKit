/* Glossary and Builder, ported from Style Foundry (its React views Glossary.jsx, Builder.jsx and
   FigmaRun.jsx) to plain DOM. The style data, weighting, prompt, Surprise me and draft rules are
   Style Foundry's own modules, shared with the main process. Loaded as a module after app.js, so
   app.js's globals (state, activeTool, renderTicketFoot, setStatusText) are available here.

   Rendering rule: text fields never cause a full repaint (that would break typing and swallow the
   click that follows a blur). They update state and call sync(), which refreshes only the
   [data-sync] blocks and [data-dis] buttons, none of which hold a text field. */

import { STYLES, FAMILIES, SOURCE, searchStyles, styleById, styleByName } from "../stylefoundry/shared/glossary/index.js";
import { DIMENSIONS, MAX_STYLES, assignRoles, normaliseWeights, rawTotal, weightsWereScaled, resolveFusion, fusionTitle } from "../stylefoundry/shared/fusion.js";
import { DELIVERABLES, buildPrompt } from "../stylefoundry/shared/prompt.js";
import { surpriseDirections } from "../stylefoundry/shared/directions.js";
import { emptyDraft, applyGenerated, isEdited, restorePrevious, toSavedPrompt, draftFromSaved, describeTarget, targetProblem } from "../stylefoundry/shared/draft.js";
import { plateSvg, FACES } from "../stylefoundry/plates.js";

/* ---------- plumbing ---------- */

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const attr = (cond, name) => (cond ? ` ${name}` : "");
const pad = (n) => String(n).padStart(2, "0");
const words = (text) => String(text || "").split(/\s+/).filter(Boolean).length;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

async function api(channel, payload) {
  const response = await window.reprokit.styleFoundry(channel, payload);
  if (!response?.ok) throw new Error(response?.error || "Something went wrong.");
  return response.value;
}

const local = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};
const keep = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Filters are a convenience.
  }
};

const KINDS = [
  ["new-file", "New Figma file", "Created in your Figma drafts. The safest choice."],
  ["draft-area", "Page in your draft file", "Adds a new page to the draft file set under Models and Figma."],
  ["new-page", "Page in another existing file", "Adds a new page. Existing pages, components and variables are left alone."]
];

const S = {
  lib: null,
  loadError: "",
  draft: emptyDraft(),
  shown: "",
  // Glossary
  q: local("sf.q", ""),
  family: local("sf.family", ""),
  sort: local("sf.sort", "order"),
  styleId: "",
  // Builder
  step: "brief",
  picking: false,
  pickQ: "",
  savingFusion: null,
  surprise: null,
  providerId: "",
  gen: { busy: false, error: "", live: "", reasoning: false },
  requestId: "",
  confirm: null,
  naming: null,
  figma: { target: null, agree: false, job: null, events: [], since: 0, error: "", status: null, check: { busy: false, message: "", ok: null }, timer: 0 },
  cfgOpen: false,
  cfgProvider: "",
  cfgKey: "",
  cfgTest: null
};

const $sf = (selector) => document.querySelector(selector);
const root = { stage: $sf("#sfView"), glossary: $sf("#sfTicketGlossary"), builder: $sf("#sfTicketBuilder"), toast: $sf("#sfToast") };

let toastTimer = 0;
function toast(message) {
  root.toast.textContent = message;
  root.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (root.toast.hidden = true), 2200);
}

let draftTimer = 0;
// The Builder's working state persists across restarts, as in Style Foundry.
function setDraft(update) {
  S.draft = typeof update === "function" ? update(S.draft) : update;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => api("draft", { draft: S.draft }).catch(() => {}), 400);
}

async function refresh() {
  try {
    S.lib = await api("library");
    S.loadError = "";
  } catch (error) {
    S.loadError = error.message;
  }
  return S.lib;
}

const provider = (id) => S.lib?.providers.find((p) => p.id === id);
const inputOf = (d) => ({ idea: d.idea, deliverable: d.deliverable, communicate: d.communicate, styles: d.styles, overrides: d.overrides, constraints: d.constraints, exclusions: d.exclusions });

function addToBuilder(name) {
  let message = `${name} added to the Builder.`;
  setDraft((d) => {
    if (d.styles.some((s) => s.name === name)) {
      message = `${name} is already in the Builder.`;
      return d;
    }
    if (d.styles.length >= MAX_STYLES) {
      message = "The Builder holds three styles. Remove one first.";
      return d;
    }
    return { ...d, styles: [...d.styles, { name, weight: d.styles.length ? Math.round(100 / (d.styles.length + 1)) : 100, note: "" }] };
  });
  toast(message);
}

/* ---------- painting ---------- */

function current() {
  return activeTool().id;
}

// Repaints a root, keeping focus, caret and textarea scroll where they were.
function repaint(node, html) {
  const active = document.activeElement;
  const key = node.contains(active) ? active.dataset.k || active.dataset.fk : null;
  let caret = null;
  try {
    caret = [active.selectionStart, active.selectionEnd, active.scrollTop];
  } catch {
    caret = null;
  }
  node.innerHTML = html;
  if (!key) return;
  const next = node.querySelector(`[data-k="${CSS.escape(key)}"], [data-fk="${CSS.escape(key)}"]`);
  if (!next) return;
  next.focus({ preventScroll: true });
  if (caret && caret[0] != null && next.setSelectionRange) {
    try {
      next.setSelectionRange(caret[0], caret[1]);
      next.scrollTop = caret[2];
    } catch {
      // Not a text field.
    }
  }
}

function paint() {
  const id = current();
  if (id !== "glossary" && id !== "builder") return;
  S.shown = id;
  if (!S.lib) {
    repaint(root.stage, S.loadError ? `<p class="sf-note bad">The Glossary and Builder could not start: ${esc(S.loadError)}</p>` : `<p class="sf-hint"><span class="sf-spin"></span> Loading…</p>`);
    refreshFoot();
    return;
  }
  if (id === "glossary") {
    repaint(root.stage, S.styleId ? stylePage() : glossaryGrid());
    repaint(root.glossary, glossaryTicket());
  } else {
    repaint(root.stage, builderStage());
    repaint(root.builder, builderTicket());
  }
  sync();
}

function refreshFoot() {
  renderTicketFoot(activeTool());
}

// Refreshes the parts that depend on typed text, without touching any text field.
function sync() {
  const id = current();
  document.querySelectorAll(".sf-view [data-sync], .sf-ticket [data-sync]").forEach((node) => {
    const fn = SYNC[node.dataset.sync];
    if (fn) node.innerHTML = fn();
  });
  document.querySelectorAll(".sf-view [data-dis], .sf-ticket [data-dis]").forEach((node) => {
    const fn = DISABLED[node.dataset.dis];
    if (fn) node.disabled = Boolean(fn());
  });
  if (id === "builder") syncMembers();
  if (id === "glossary" || id === "builder") refreshFoot();
}

/* ---------- Glossary ---------- */

function filtered() {
  const found = searchStyles(S.q).filter((s) => !S.family || s.family === S.family);
  return S.sort === "az" ? [...found].sort((a, b) => a.name.localeCompare(b.name)) : found;
}

function credit() {
  return `<p class="sf-credit">Styles 1–50 and their order come from <a href="#" data-act="open-url" data-arg="${esc(SOURCE.url)}">“${esc(SOURCE.title)}”</a> by ${esc(SOURCE.author)}, ${esc(SOURCE.publication)}, ${esc(SOURCE.date)}.
  Style 51 is a Style Foundry addition. The summaries here are written for Style Foundry. Historical notes are kept apart from present-day interpretation.</p>`;
}

function glossaryGrid() {
  const list = filtered();
  if (!list.length) {
    return `<div class="sf-empty">No style matches “${esc(S.q)}”${S.family ? ` in ${esc(S.family)}` : ""}.<button class="btn quiet small" type="button" data-act="clear-search">Clear search</button></div>`;
  }
  return `<div class="sf-grid">${list
    .map(
      (s) => `<button class="sf-card" type="button" data-act="style" data-arg="${s.id}" data-fk="card-${s.id}">
        ${plateSvg(s.id, { cls: "sf-plate", title: s.name })}
        <span class="sf-card-meta"><span class="sf-num">${pad(s.order)}</span><span class="sf-name">${esc(s.name)}</span></span>
        <span class="sf-fam">${esc(s.family)}</span>
      </button>`
    )
    .join("")}</div>${credit()}`;
}

const list = (items) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
const mini = (name) => {
  const s = styleByName(name);
  return s ? `<button class="sf-mini" type="button" data-act="style" data-arg="${s.id}">${plateSvg(s.id, { title: s.name })}<span>${esc(s.name)}</span></button>` : "";
};

function neighbours(s) {
  return { prev: STYLES[(s.order - 2 + STYLES.length) % STYLES.length], next: STYLES[s.order % STYLES.length] };
}

function stylePage() {
  const s = styleById(S.styleId);
  if (!s) return `<div class="sf-empty">That style does not exist.<button class="btn quiet small" type="button" data-act="grid">Back to the glossary</button></div>`;
  const { prev, next } = neighbours(s);
  const inBuilder = S.draft.styles.some((x) => x.name === s.name);
  const row = (label, body) => `<div class="sf-row"><dt>${label}</dt><dd>${body}</dd></div>`;
  return `<div class="sf-crumb"><button type="button" class="link" data-act="grid">Glossary</button><span aria-hidden="true">/</span><span>${pad(s.order)} of ${STYLES.length}</span></div>
  <div class="sf-style">
    <div class="sf-style-left">
      ${plateSvg(s.id, { cls: "sf-plate", title: `${s.name} specimen` })}
      <span class="sf-hint">Specimen drawn in the style. Use ← and → to move through the glossary.</span>
    </div>
    <article>
      <div class="sf-sub">${esc(s.family)}</div>
      <h2 class="sf-style-name" style="font-family:${esc(FACES[s.id] || "inherit")}">${esc(s.name)}</h2>
      <p class="sf-lede">${esc(s.definition)}</p>
      <div class="sf-tools">
        <button class="btn ${inBuilder ? "quiet" : "accent"} small" type="button" data-act="${inBuilder ? "open-builder" : "add-style"}" data-arg="${esc(s.name)}">${inBuilder ? "In the Builder: open it" : "Add to Builder"}</button>
      </div>
      <dl class="sf-rows">
        ${row("Background", `<div class="sf-twin"><div><b>Documented</b>${esc(s.origin)}</div><div><b>Present-day reading</b>${esc(s.reading)}</div></div>`)}
        ${row("Core principles", list(s.principles))}
        ${row("Layout and hierarchy", `${esc(s.layout)} ${esc(s.hierarchy)}`)}
        ${row("Typography", esc(s.typography))}
        ${row("Colour", esc(s.colour))}
        ${row("Geometry and spacing", `${esc(s.geometry)} ${esc(s.spacing)}`)}
        ${row("Imagery", esc(s.imagery))}
        ${row("Materials and texture", esc(s.materials))}
        ${row("Decoration", esc(s.decoration))}
        ${row("Interface", `${esc(s.components)} ${esc(s.interaction)}`)}
        ${row("Mood", esc(s.mood))}
        ${row("Suits", esc(s.applications.join(", ")))}
        ${row("Often misread as", list(s.misreadings))}
        ${row("Avoid", list(s.avoid))}
        ${row("Related", `<div class="sf-minis">${s.related.map(mini).join("")}</div>`)}
        ${row("Contrasting", `<div class="sf-minis">${s.contrast.map(mini).join("")}</div>`)}
      </dl>
      <nav class="sf-pager" aria-label="Previous and next style">
        <button type="button" data-act="style" data-arg="${prev.id}"><small>← Previous</small><span>${esc(prev.name)}</span></button>
        <button type="button" data-act="style" data-arg="${next.id}" class="right"><small>Next →</small><span>${esc(next.name)}</span></button>
      </nav>
      ${credit()}
    </article>
  </div>`;
}

function glossaryTicket() {
  if (S.styleId && styleById(S.styleId)) {
    const s = styleById(S.styleId);
    const { prev, next } = neighbours(s);
    return `<div class="field"><span class="label">Style</span><div class="readout"><span>${pad(s.order)} · ${esc(s.name)}</span></div></div>
    <div class="sf-tools">
      <button class="btn quiet small" type="button" data-act="style" data-arg="${prev.id}" title="${esc(prev.name)}">← Previous</button>
      <button class="btn quiet small" type="button" data-act="style" data-arg="${next.id}" title="${esc(next.name)}">Next →</button>
      <button class="btn quiet small" type="button" data-act="grid">All styles</button>
    </div>
    <div class="note"><strong>${esc(s.family)}</strong><p>${esc(s.clue)}</p></div>
    ${builderNote()}`;
  }
  return `<label class="field"><span class="label">Search styles</span><span class="control"><input data-k="q" type="search" placeholder="Name or trait: grid, neon, serif" value="${esc(S.q)}" /></span></label>
  <label class="field"><span class="label">Family</span><span class="control select"><select data-k="family"><option value="">All families</option>${FAMILIES.map((f) => `<option${attr(f === S.family, "selected")}>${esc(f)}</option>`).join("")}</select></span></label>
  <label class="field"><span class="label">Sort</span><span class="control select"><select data-k="sort"><option value="order"${attr(S.sort === "order", "selected")}>Article order</option><option value="az"${attr(S.sort === "az", "selected")}>A to Z</option></select></span></label>
  <div class="note"><strong>${STYLES.length} styles</strong><p>Each with what it does to layout, type, colour and image. Open one to study it or send it to the Builder.</p></div>
  ${builderNote()}`;
}

function builderNote() {
  const names = S.draft.styles.map((s) => s.name);
  return `<div class="field"><span class="label">In the Builder</span><p class="sf-hint">${names.length ? esc(names.join(" + ")) : "Nothing yet. Add up to three styles."}</p>${names.length ? `<button class="btn quiet small sf-start" type="button" data-act="open-builder">Open the Builder</button>` : ""}</div>`;
}

function glossaryFoot() {
  if (S.styleId && styleById(S.styleId)) {
    const s = styleById(S.styleId);
    const inBuilder = S.draft.styles.some((x) => x.name === s.name);
    return { label: inBuilder ? "Open the Builder" : "Add to Builder", left: `${pad(s.order)} of ${STYLES.length}`, right: s.family, hint: "⌘↵ add · ← → browse · esc all styles", mode: "ready" };
  }
  const n = filtered().length;
  return { label: "Random style", left: n === STYLES.length ? `${STYLES.length} styles` : `${n} of ${STYLES.length}`, right: S.family || "All families", hint: "⌘↵ random style", mode: "ready" };
}

/* ---------- Builder: stage ---------- */

function steps() {
  const reach = { brief: true, prompt: Boolean(S.draft.text), figma: Boolean(S.draft.text) };
  return `<nav class="sf-steps" aria-label="Builder steps">${[
    ["brief", "Brief"],
    ["prompt", "Prompt"],
    ["figma", "Figma"]
  ]
    .map(([id, label], i) =>
      reach[id] ? `<button type="button" data-act="step" data-arg="${id}"${S.step === id ? ' aria-current="step"' : ""}>${i + 1}. ${label}</button>` : `<span>${i + 1}. ${label}</span>`
    )
    .join("")}</nav>`;
}

function builderStage() {
  const step = S.step !== "brief" && !S.draft.text ? "brief" : S.step;
  S.step = step;
  return steps() + (step === "prompt" ? promptStage() : step === "figma" ? figmaStage() : briefStage());
}

function seg(key, value, options) {
  return `<div class="segment-tabs sf-seg" role="group">${options
    .map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<button type="button" class="${v === value ? "active" : ""}" aria-pressed="${v === value}" data-act="seg" data-arg="${esc(key)}|${esc(v)}">${esc(l)}</button>`;
    })
    .join("")}</div>`;
}

function area(key, label, value, placeholder, rows, extra = "") {
  return `<label class="field"><span class="label">${label}</span><textarea class="sf-area" rows="${rows}" data-k="${key}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>${extra}</label>`;
}

function briefStage() {
  const d = S.draft;
  const saved = (S.lib.prompts || []).filter((p) => !p.archived);
  return `<div class="sf-brief">
    ${area("d.idea", "What are you designing?", d.idea, "A desktop portfolio for a documentary and street photographer.", 2)}
    <div class="field"><span class="label">Deliverable</span>${seg("deliverable", d.deliverable, DELIVERABLES)}</div>
    ${area("d.communicate", "What should it communicate?", d.communicate, "Observational, serious, contemporary, image-led, and not trendy.", 2)}
    ${area("d.constraints", "Creative constraints", d.constraints, "Black and warm off-white. Photography must dominate. No rounded cards.", 3, `<small class="sf-hint">Kept word for word. They override every style rule.</small>`)}
    ${area("d.exclusions", "Exclusions <span class=\"sf-opt\">optional</span>", d.exclusions, "No neon AI gradients, glass panels, generic SaaS sections or tiny image cards.", 2)}
    <div class="sf-tools">
      <button class="btn accent small" type="button" data-act="write" data-dis="write">Write prompt</button>
      <button class="btn quiet small" type="button" data-act="surprise-open" data-dis="surprise">Surprise me</button>
      <span class="sf-hint" data-sync="briefHint"></span>
    </div>
    ${saved.length ? `<label class="field sf-narrow"><span class="label">Open a saved prompt</span><span class="control select"><select data-k="openSaved"><option value="">Choose…</option>${saved.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></span></label>` : ""}
  </div>
  ${S.surprise ? `<section class="sf-surprise" aria-label="Suggested directions">${surpriseHead()}<div data-sync="directions"></div></section>` : ""}`;
}

function surpriseHead() {
  const sp = S.surprise;
  const p = provider(sp.providerId);
  return `<div class="sf-surprise-head">
    <div><h2>Three directions</h2><p class="sf-hint">Built from your idea, deliverable, message and constraints.</p></div>
    <div class="sf-tools">${seg("surpriseSource", sp.source, [["glossary", "From the glossary"], ["model", "Ask a model"]])}<button class="btn quiet small" type="button" data-act="surprise-close">Close</button></div>
  </div>
  ${
    sp.source === "glossary"
      ? `<div class="sf-tools"><span class="sf-hint">Matched against the glossary on this Mac. No model involved.</span><button class="btn quiet small" type="button" data-act="surprise-round">Show three others</button></div>`
      : `<div class="sf-tools">
          <span class="control select sf-provider"><select data-k="surpriseProvider">${providerOptions(sp.providerId)}</select></span>
          ${providerTag(p)}
          <button class="btn accent small" type="button" data-act="surprise-ask"${attr(sp.busy || !p, "disabled")}>${sp.busy ? "Asking…" : `Ask ${esc(p?.name || "")}${p?.location === "cloud" ? " (sends the brief)" : ""}`}</button>
          ${sp.busy ? `<span class="sf-spin"></span>` : ""}
        </div>
        ${sp.error ? `<p class="sf-note bad">${esc(sp.error)}</p>` : ""}`
  }`;
}

function directionsHtml() {
  const sp = S.surprise;
  if (!sp) return "";
  const dirs = sp.source === "glossary" ? surpriseDirections(inputOf(S.draft), sp.round) : sp.modelDirs;
  sp.shown = dirs || null;
  if (!dirs) return "";
  return `<div class="sf-directions">${dirs
    .map(
      (d, i) => `<article class="sf-dir">
      ${strip(d.styles, true)}
      <h3>${esc(d.name)}</h3>
      <ul>${d.styles.map((s) => `<li><b>${esc(s.name)} ${s.weight}%</b> <span>controls ${esc(s.role)}</span></li>`).join("")}</ul>
      <p>${esc(d.rationale)}</p>
      <p><span class="sf-hint">Character</span><br />${esc(d.character)}</p>
      <p class="sf-risk"><span class="sf-hint">Risk</span><br />${esc(d.risk)}</p>
      <div class="sf-tools">
        <button class="btn accent small" type="button" data-act="dir-write" data-arg="${i}">Use and write prompt</button>
        <button class="btn quiet small" type="button" data-act="dir-use" data-arg="${i}">Use and adjust</button>
        <button class="btn quiet small" type="button" data-act="dir-save" data-arg="${i}">Save direction</button>
      </div>
    </article>`
    )
    .join("")}</div>`;
}

function providerOptions(selected) {
  return S.lib.providers.map((x) => `<option value="${x.id}"${attr(x.id === selected, "selected")}>${esc(x.name)}${x.model ? ` · ${esc(x.model)}` : ""}</option>`).join("");
}

function providerTag(p) {
  if (!p) return "";
  return `<span class="stamp ${p.location === "cloud" ? "gold" : "outline"}">${p.location === "cloud" ? "Cloud" : "On this Mac"}</span>`;
}

function promptStage() {
  const p = provider(S.providerId);
  const value = S.gen.busy ? S.gen.live || (S.gen.reasoning ? `${p?.name} is reasoning before it writes. Local models can take a minute or two.` : "Waiting for the model…") : S.draft.text;
  return `<div data-sync="pending"></div>
  <label class="sr-only" for="sfPrompt">Prompt</label>
  <textarea id="sfPrompt" class="sf-prompt" data-k="d.text"${attr(S.gen.busy, "readonly")}>${esc(value)}</textarea>
  <div class="sf-status" data-sync="promptStatus"></div>`;
}

function pendingHtml() {
  if (!S.draft.pendingText) return "";
  return `<div class="sf-confirm">The brief changed. A new glossary draft is ready, but it would replace your edited text.
    <div class="sf-tools"><button class="btn accent small" type="button" data-act="pending-replace">Replace my edits</button><button class="btn quiet small" type="button" data-act="pending-keep">Keep my edits</button></div></div>`;
}

function promptStatusHtml() {
  const d = S.draft;
  const parts = [`${words(d.text)} words`, `Written by ${esc(d.generatedBy?.name || "you")}${d.generatedBy?.model ? ` · ${esc(d.generatedBy.model)}` : ""}`];
  if (isEdited(d)) parts.push("· edited by you");
  if (d.savedName) parts.push(`· saved as “${esc(d.savedName)}”${d.text !== d.generatedText ? ", with unsaved changes" : ""}`);
  return parts.map((x) => `<span>${x}</span>`).join("");
}

/* ---------- Builder: Figma ---------- */

function figmaTarget() {
  const settings = S.lib.settings;
  if (!S.figma.target) {
    S.figma.target = {
      kind: settings.figmaDefaultTarget === "draft-area" && !settings.figmaDraftFileUrl ? "new-file" : settings.figmaDefaultTarget || "new-file",
      name: `ReproKit · ${(S.draft.savedName || S.draft.idea || "Draft").slice(0, 48)}`,
      url: settings.figmaDraftFileUrl || ""
    };
  }
  const t = S.figma.target;
  return t.kind === "draft-area" ? { ...t, url: settings.figmaDraftFileUrl } : t;
}

const figmaRunning = () => S.figma.job?.status === "running";
const needsSave = () => !S.draft.savedId || isEdited(S.draft) || S.draft.text !== S.draft.generatedText;

function figmaStatusHtml() {
  const status = S.figma.status;
  if (!status) return `<span class="sf-status"><span class="sf-spin"></span> Checking the agent…</span>`;
  if (status.error) return `<p class="sf-note bad">${esc(status.error)}</p>`;
  const agent = status.agents[0];
  const identity = S.lib.settings.figmaIdentity;
  const lines = [
    [agent.installed, agent.installed ? `Codex ${agent.version} installed` : "Codex is not installed. Figma creation needs it."],
    [agent.loggedIn, agent.loggedIn ? "Codex is signed in" : "Codex is not signed in. Run “codex login” once in Terminal."],
    [agent.figmaConfigured, agent.figmaConfigured ? "Figma MCP server configured in Codex" : "Figma is not configured in Codex. Run “codex mcp add figma --url https://mcp.figma.com/mcp”."],
    [Boolean(identity), identity ? `Figma access checked: ${identity.handle} · ${identity.plans.map((p) => `${p.name}, ${p.seat} seat`).join("; ")}` : "Figma access not checked yet"]
  ];
  const check = S.figma.check;
  return `<div class="sf-lines">${lines.map(([ok, text]) => `<div class="sf-line"><i class="sf-dot ${ok ? "ok" : "warn"}"></i>${esc(text)}</div>`).join("")}
    ${identity ? `<span class="sf-hint">Checked ${esc(new Date(identity.checkedAt).toLocaleString())}</span>` : ""}
    <div class="sf-tools"><button class="btn quiet small" type="button" data-act="figma-verify"${attr(check.busy || !agent.installed, "disabled")}>${check.busy ? "Checking…" : "Check Figma access"}</button>
    ${check.busy ? `<span class="sf-hint">Asks Codex to call Figma's whoami. Reads only, takes about 20 seconds.</span>` : ""}</div>
    ${check.message ? `<p class="sf-note ${check.ok ? "ok" : "bad"}">${esc(check.message)}</p>` : ""}</div>`;
}

function figmaStage() {
  const settings = S.lib.settings;
  const t = figmaTarget();
  const running = figmaRunning();
  const o = S.figma.job?.outcome;
  return `<div class="sf-flow">
    <section><h2>1. Prompt</h2><div class="sf-stack"><pre>${esc(S.draft.text)}</pre>
      <span class="sf-hint">${words(S.draft.text)} words. <button type="button" class="link" data-act="step" data-arg="prompt">Edit the prompt</button></span></div></section>
    <section><h2>2. Agent</h2><div class="sf-stack">
      <p><b>Codex</b>, using its Figma connection. ${settings.figmaAgentModel ? `Model: ${esc(settings.figmaAgentModel)}.` : "Model: your Codex default."}</p>
      <p class="sf-hint">Prompt-only models such as local Qwen cannot operate Figma here: Figma accepts MCP connections only from listed clients, and LM Studio has no MCP client. The prompt can come from any model; Codex carries it into Figma.</p>
      ${figmaStatusHtml()}
    </div></section>
    <section><h2>3. Target</h2><div class="sf-stack">
      <div class="sf-choices" role="radiogroup" aria-label="Where to create the design">
        ${KINDS.map(
          ([k, label, hint]) => `<label class="sf-choice${S.figma.target.kind === k ? " on" : ""}"><input type="radio" name="sfKind" data-k="t.kind" value="${k}"${attr(S.figma.target.kind === k, "checked")}${attr(running || (k === "draft-area" && !settings.figmaDraftFileUrl), "disabled")} />
          <span>${label}<small>${k === "draft-area" && !settings.figmaDraftFileUrl ? "Set a draft file under Models and Figma to use this." : hint}</small></span></label>`
        ).join("")}
      </div>
      <label class="field"><span class="label">${S.figma.target.kind === "new-file" ? "File name" : "Page name"}</span><span class="control"><input data-k="t.name" value="${esc(S.figma.target.name)}"${attr(running, "disabled")} /></span></label>
      ${S.figma.target.kind === "new-page" ? `<label class="field"><span class="label">Figma file URL</span><span class="control"><input data-k="t.url" value="${esc(S.figma.target.url)}" placeholder="https://www.figma.com/design/…"${attr(running, "disabled")} /></span></label>` : ""}
      <div data-sync="target"></div>
    </div></section>
    <section><h2>4. Create</h2><div class="sf-stack">
      ${
        running
          ? `<div class="sf-tools"><span class="sf-spin"></span><span>Working in Figma…</span><button class="btn quiet small" type="button" data-act="figma-cancel">Cancel</button></div>`
          : `<div class="sf-tools"><span class="sf-hint">${needsSave() ? "Saves this prompt first, so the result can be linked to it. Use Create in Figma below." : "Usually takes a few minutes. Use Create in Figma below."}</span></div>`
      }
      ${S.figma.error ? `<p class="sf-note bad">${esc(S.figma.error)}</p>` : ""}
      ${S.figma.events.length ? `<ul class="sf-log" aria-live="polite">${S.figma.events.map((e) => `<li class="${esc(e.kind)}">${esc(e.text)}</li>`).join("")}</ul>` : ""}
      ${
        o
          ? `<div class="sf-result" role="status"><h3>${{ succeeded: "Created in Figma", partial: "Partly created", failed: "Nothing was created", cancelled: "Cancelled" }[o.status] || ""}</h3>
          <p>${esc(o.message)}</p>
          ${o.writes > 0 ? `<span class="sf-hint">${o.writes} building step${o.writes > 1 ? "s" : ""} confirmed by Figma${o.failedWrites ? `, ${o.failedWrites} failed` : ""}.</span>` : ""}
          ${o.url ? `<div class="sf-tools"><button class="btn accent small" type="button" data-act="open-url" data-arg="${esc(o.url)}">Open in Figma</button></div>` : ""}</div>`
          : ""
      }
    </div></section>
  </div>`;
}

function targetHtml() {
  const t = figmaTarget();
  const problem = targetProblem(t);
  const existing = t.kind !== "new-file";
  return `<p class="sf-note">${esc(problem || `Will write to: ${describeTarget(t)}`)}</p>
  ${existing && !problem ? `<label class="sf-check"><input type="checkbox" data-k="agree"${attr(S.figma.agree, "checked")}${attr(figmaRunning(), "disabled")} /> I understand this adds a page to an existing file. Nothing else in the file will be changed.</label>` : ""}`;
}

/* ---------- Builder: ticket ---------- */

function strip(styles, thin, label) {
  const valid = styles.filter((s) => styleByName(s.name));
  if (!valid.length) return `<div class="sf-strip empty${thin ? " thin" : ""}">${esc(label || "No styles yet")}</div>`;
  const shares = normaliseWeights(valid.map((s) => s.weight));
  return `<div class="sf-strip${thin ? " thin" : ""}" role="img" aria-label="${esc(valid.map((s, i) => `${s.name} ${shares[i]}%`).join(", "))}">${valid
    .map((s, i) => `<div style="flex:${shares[i]} 1 0">${plateSvg(styleByName(s.name).id, { slice: true })}</div>`)
    .join("")}</div>`;
}

function fusionTicket() {
  const styles = S.draft.styles;
  const fusions = S.lib.fusions.filter((f) => !f.archived);
  return `<div class="sf-fusion-head"><span class="label">Fusion</span><span class="sf-hint">${styles.length} of ${MAX_STYLES} styles</span></div>
  <div data-sync="strip"></div>
  <div data-sync="scaled"></div>
  <div class="sf-members">${styles
    .map((s, i) => {
      const st = styleByName(s.name);
      return `<div class="sf-member">
        <button type="button" class="sf-member-plate" data-act="style-from-builder" data-arg="${st?.id || ""}" aria-label="Open ${esc(s.name)} in the glossary">${st ? plateSvg(st.id, { slice: true }) : ""}</button>
        <div class="sf-member-body"><b>${esc(s.name)}</b><span class="sf-hint" data-sync="controls" data-i="${i}"></span></div>
        <div class="sf-share" data-sync="share" data-i="${i}"></div>
        <div class="sf-member-ctl">
          <input type="range" class="range sf-range" min="0" max="100" step="5" value="${s.weight}" style="--fill:${s.weight}%" data-k="w.${i}" aria-label="${esc(s.name)} influence" />
          <div class="sf-tools"><span class="control sf-grow"><input data-k="n.${i}" value="${esc(s.note || "")}" placeholder="Role note, e.g. lighting only" aria-label="${esc(s.name)} role note" /></span>
          <button class="btn quiet small" type="button" data-act="remove-style" data-arg="${i}">Remove</button></div>
        </div>
      </div>`;
    })
    .join("")}</div>
  ${
    S.picking
      ? `<div class="sf-picker"><div class="sf-tools"><span class="control sf-grow"><input data-k="pickQ" value="${esc(S.pickQ)}" placeholder="Find a style" aria-label="Find a style" /></span><button class="btn quiet small" type="button" data-act="pick-close">Close</button></div>
        <div class="sf-pick-list" data-sync="picklist"></div></div>`
      : `<div class="sf-tools">
        <button class="btn quiet small" type="button" data-act="pick-open"${attr(styles.length >= MAX_STYLES, "disabled")}>Add style</button>
        ${
          styles.length
            ? S.savingFusion === null
              ? `<button class="btn quiet small" type="button" data-act="fusion-name">Save fusion</button>`
              : `<span class="control sf-grow"><input data-k="fusionName" value="${esc(S.savingFusion)}" placeholder="Fusion name" aria-label="Fusion name" /></span><button class="btn accent small" type="button" data-act="fusion-save">Save</button><button class="btn quiet small" type="button" data-act="fusion-cancel">Cancel</button>`
            : ""
        }
      </div>
      ${fusions.length ? `<label class="field"><span class="label">Use a saved fusion</span><span class="control select"><select data-k="useFusion"><option value="">Choose…</option>${fusions.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</select></span></label>` : ""}`
  }
  <div data-sync="matrix"></div>`;
}

function matrixHtml() {
  const styles = S.draft.styles;
  if (styles.length < 2) return "";
  const roles = assignRoles(styles, S.draft.overrides);
  return `<div class="sf-matrix-wrap"><span class="label">Who controls what</span>
  <p class="sf-hint">Assigned from each style's strengths and share. Click a cell to hand that dimension to another style; click again to release it.</p>
  <table class="sf-matrix"><thead><tr><th scope="col">Dimension</th>${styles
    .map((s) => {
      const st = styleByName(s.name);
      return `<th scope="col" title="${esc(s.name)}">${st ? plateSvg(st.id, { slice: true, title: s.name }) : ""}<span>${esc(s.name)}</span></th>`;
    })
    .join("")}</tr></thead>
  <tbody>${DIMENSIONS.map(
    (d) => `<tr><td>${d.label}</td>${styles
      .map((s) => {
        const on = roles[d.key] === s.name;
        const pinned = S.draft.overrides?.[d.key] === s.name;
        return `<td><button type="button" class="${pinned ? "pinned" : ""}" aria-pressed="${on}" aria-label="${esc(`${d.label}: ${s.name}${pinned ? ", set by you" : ""}`)}" data-act="pin" data-arg="${d.key}|${esc(s.name)}" data-fk="pin-${d.key}-${esc(s.name)}"><span></span></button></td>`;
      })
      .join("")}</tr>`
  ).join("")}</tbody></table></div>`;
}

function pickListHtml() {
  const exclude = S.draft.styles.map((s) => s.name);
  const found = searchStyles(S.pickQ).filter((s) => !exclude.includes(s.name));
  if (!found.length) return `<span class="sf-hint">No match.</span>`;
  return found.map((s) => `<button type="button" data-act="pick" data-arg="${esc(s.name)}">${plateSvg(s.id, { slice: true })}<span>${esc(s.name)}</span></button>`).join("");
}

function promptTicket() {
  const d = S.draft;
  const p = provider(S.providerId);
  const { members } = resolveFusion(d.styles, d.overrides);
  return `<div class="field"><span class="label">Styles</span>${strip(d.styles, true)}
    <span class="sf-hint">${esc(members.map((m) => `${m.name} ${m.share}%`).join(" + "))}</span>
    <button class="btn quiet small sf-start" type="button" data-act="step" data-arg="brief">Change styles or weights</button></div>
  <div class="field"><span class="label">Rewrite with a model</span>
    <span class="control select"><select data-k="provider"${attr(S.gen.busy, "disabled")}>${providerOptions(S.providerId)}</select></span>
    <div class="sf-status">${providerTag(p)}<span>${p?.location === "cloud" ? "Sends the brief to this provider." : "Stays on this Mac."}</span></div>
    ${
      S.gen.busy
        ? `<div class="sf-tools"><span class="sf-spin"></span><span class="sf-hint">Writing with ${esc(p?.name)}…</span><button class="btn quiet small" type="button" data-act="gen-stop">Stop</button></div>`
        : `<button class="btn quiet small sf-start" type="button" data-act="ask" data-arg="model"${attr(!p, "disabled")}>Rewrite with ${esc(p?.name || "a model")}</button>`
    }
    ${S.gen.error ? `<p class="sf-note bad">${esc(S.gen.error)}</p>` : ""}
    <button class="btn quiet small sf-start" type="button" data-act="ask" data-arg="glossary"${attr(S.gen.busy, "disabled")}>Regenerate glossary draft</button>
    ${d.previousText != null ? `<button class="btn quiet small sf-start" type="button" data-act="restore"${attr(S.gen.busy, "disabled")}>Restore previous text</button>` : ""}
    ${
      S.confirm
        ? `<div class="sf-confirm">Your edits will be replaced. The current text stays available under Restore previous.
          <div class="sf-tools"><button class="btn accent small" type="button" data-act="confirm-yes">Replace</button><button class="btn quiet small" type="button" data-act="confirm-no">Cancel</button></div></div>`
        : ""
    }
  </div>
  <div class="field"><span class="label">Keep it</span>
    <div class="sf-tools"><button class="btn quiet small" type="button" data-act="copy">Copy</button>
    ${S.naming === null ? `<button class="btn quiet small" type="button" data-act="name-open">${d.savedId ? "Save changes" : "Save"}</button>` : ""}</div>
    ${
      S.naming !== null
        ? `<span class="control"><input data-k="promptName" value="${esc(S.naming)}" placeholder="Prompt name" aria-label="Prompt name" /></span>
        <div class="sf-tools"><button class="btn accent small" type="button" data-act="save">${d.savedId ? "Save changes" : "Save"}</button>
        ${d.savedId ? `<button class="btn quiet small" type="button" data-act="save-new">Save as new</button>` : ""}
        <button class="btn quiet small" type="button" data-act="name-cancel">Cancel</button></div>`
        : ""
    }
    ${d.savedId ? `<span class="sf-hint">Linked to the saved prompt “${esc(d.savedName)}”. Regenerating never changes it until you save.</span>` : ""}
  </div>
  <p class="sf-hint">Next: Design in Figma, below. You will see the agent and the target before anything is written.</p>`;
}

function figmaTicket() {
  return `<div class="note"><strong>Figma, through Codex</strong><p>Codex holds its own Figma sign-in, so ReproKit never sees a Figma credential. A run pre-approves Figma's tools for that run only; Codex's sandbox stays read-only. Success is decided from the tool results, not from the agent's claim.</p></div>`;
}

function configHtml() {
  const lib = S.lib;
  const p = provider(S.cfgProvider) || lib.providers[0];
  S.cfgProvider = p?.id || "";
  const test = S.cfgTest;
  return `<div class="sf-config">
    <button class="sf-config-head" type="button" data-act="cfg-toggle" aria-expanded="${S.cfgOpen}"><span class="label">Models and Figma</span><span class="sf-hint">${S.cfgOpen ? "Hide" : "Show"}</span></button>
    ${
      S.cfgOpen
        ? `<div class="sf-config-body">
      <label class="field"><span class="label">Default prompt model</span><span class="control select"><select data-k="cfg.default">${providerOptions(lib.settings.defaultProvider)}</select></span></label>
      <label class="field"><span class="label">Edit provider</span><span class="control select"><select data-k="cfg.provider">${lib.providers.map((x) => `<option value="${x.id}"${attr(x.id === p.id, "selected")}>${esc(x.name)}</option>`).join("")}</select></span></label>
      <div class="sf-status">${providerTag(p)}<span>${esc(p.figmaNote || "")}</span></div>
      ${p.type !== "codex-cli" ? `<label class="field"><span class="label">Address</span><span class="control"><input data-k="cfg.baseUrl" value="${esc(p.baseUrl || "")}" /></span></label>` : ""}
      <div class="field-row">
        <label class="field"><span class="label">Model</span><span class="control"><input data-k="cfg.model" value="${esc(p.model || "")}" placeholder="${p.type === "codex-cli" ? "Codex default" : ""}" /></span></label>
        ${p.type !== "codex-cli" ? `<label class="field"><span class="label">Output limit</span><span class="control"><input data-k="cfg.maxTokens" type="number" min="256" step="256" value="${esc(p.maxTokens || "")}" /></span></label>` : ""}
      </div>
      ${
        p.needsKey
          ? `<div class="field"><span class="label">API key ${p.keyStored ? "· stored in the Keychain" : "· none stored"}</span>
            <span class="control"><input data-k="cfg.key" type="password" value="" placeholder="${p.keyStored ? "Replace the stored key" : "Paste a key"}" autocomplete="off" /></span>
            <div class="sf-tools"><button class="btn quiet small" type="button" data-act="cfg-key-save">Save key</button>${p.keyStored ? `<button class="btn quiet small" type="button" data-act="cfg-key-remove">Remove key</button>` : ""}</div></div>`
          : ""
      }
      <div class="sf-tools"><button class="btn quiet small" type="button" data-act="cfg-test"${attr(test?.busy, "disabled")}>${test?.busy ? "Testing…" : "Test connection"}</button></div>
      ${test?.message ? `<p class="sf-note ${test.ok ? "ok" : "bad"}">${esc(test.message)}</p>` : ""}
      <label class="field"><span class="label">Codex model for Figma</span><span class="control"><input data-k="cfg.figmaModel" value="${esc(lib.settings.figmaAgentModel || "")}" placeholder="Codex default" /></span></label>
      <label class="field"><span class="label">Draft Figma file</span><span class="control"><input data-k="cfg.draftUrl" value="${esc(lib.settings.figmaDraftFileUrl || "")}" placeholder="https://www.figma.com/design/…" /></span></label>
      <label class="field"><span class="label">Default Figma target</span><span class="control select"><select data-k="cfg.target">${KINDS.map(([k, label]) => `<option value="${k}"${attr(lib.settings.figmaDefaultTarget === k, "selected")}>${label}</option>`).join("")}</select></span></label>
      <div class="sf-tools"><button class="btn quiet small" type="button" data-act="import">Import from Style Foundry…</button><button class="btn quiet small" type="button" data-act="reveal-data">Show library</button></div>
      <p class="sf-hint">Keys live in the macOS Keychain under “Style Foundry”, shared with the Style Foundry app. Prompts and fusions are kept in ${esc(lib.dataDir)}.</p>
    </div>`
        : ""
    }
  </div>`;
}

function builderTicket() {
  const step = S.step;
  return (step === "prompt" ? promptTicket() : step === "figma" ? figmaTicket() : fusionTicket()) + configHtml();
}

function builderFoot() {
  const d = S.draft;
  if (S.step === "prompt") {
    return { label: "Design in Figma →", disabled: S.gen.busy || !d.text.trim(), left: `${words(d.text)} words`, right: d.generatedBy?.name || "you", hint: "⌘↵ go to Figma", mode: d.text.trim() ? "ready" : "" };
  }
  if (S.step === "figma") {
    if (figmaRunning()) return { label: "Cancel the run", left: "Working in Figma", right: `${S.figma.events.length} steps`, hint: "Usually takes a few minutes", mode: "running" };
    const t = figmaTarget();
    const problem = targetProblem(t);
    const blocked = Boolean(problem) || (t.kind !== "new-file" && !S.figma.agree);
    return { label: S.figma.job ? "Run again" : "Create in Figma", disabled: blocked, left: t.kind === "new-file" ? "New Figma file" : "New page", right: "Codex", hint: needsSave() ? "Saves the prompt first" : "⌘↵ create", mode: blocked ? "" : "ready" };
  }
  const can = Boolean(d.idea.trim() && d.styles.length);
  return { label: "Write prompt", disabled: !can, left: `${d.styles.length} of ${MAX_STYLES} styles`, right: d.deliverable, hint: "⌘↵ write prompt", mode: can ? "ready" : "" };
}

/* ---------- sync tables ---------- */

const SYNC = {
  briefHint: () => {
    const d = S.draft;
    return d.idea.trim() && d.styles.length ? "" : d.idea.trim() ? "Add at least one style, or use Surprise me." : "Start with the idea.";
  },
  directions: directionsHtml,
  pending: pendingHtml,
  promptStatus: promptStatusHtml,
  target: targetHtml,
  strip: () => strip(S.draft.styles, false, "Add a style, or let Surprise me suggest three directions"),
  scaled: () => (weightsWereScaled(S.draft.styles) ? `<p class="sf-hint">Sliders add up to ${rawTotal(S.draft.styles)}. Shares are scaled to 100, as shown on the right.</p>` : ""),
  matrix: matrixHtml,
  picklist: pickListHtml
};
// share and controls are per member; they read their index from data-i.
function syncMembers() {
  const shares = normaliseWeights(S.draft.styles.map((s) => s.weight));
  const roles = assignRoles(S.draft.styles, S.draft.overrides);
  document.querySelectorAll('.sf-ticket [data-sync="share"]').forEach((n) => (n.textContent = `${shares[Number(n.dataset.i)] ?? 0}%`));
  document.querySelectorAll('.sf-ticket [data-sync="controls"]').forEach((n) => {
    const s = S.draft.styles[Number(n.dataset.i)];
    const controls = s ? DIMENSIONS.filter((d) => roles[d.key] === s.name).map((d) => d.label.toLowerCase()) : [];
    n.textContent = `Controls ${controls.join(", ") || "nothing yet"}`;
  });
}

const DISABLED = {
  write: () => !(S.draft.idea.trim() && S.draft.styles.length),
  surprise: () => !S.draft.idea.trim()
};

/* ---------- actions ---------- */

function writePrompt() {
  const text = buildPrompt(inputOf(S.draft));
  setDraft((d) => (d.text && isEdited(d) ? { ...d, pendingText: text } : applyGenerated(d, text, { name: "Glossary draft", location: "local" })));
  S.step = "prompt";
  paintAll();
}

function runGlossary() {
  setDraft((d) => ({ ...applyGenerated(d, buildPrompt(inputOf(d)), { name: "Glossary draft", location: "local" }), pendingText: undefined }));
  paintAll();
}

async function runModel() {
  const p = provider(S.providerId);
  if (!p) return;
  const id = uuid();
  S.requestId = id;
  S.gen = { busy: true, error: "", live: "", reasoning: false };
  paintAll();
  try {
    const out = await api("generate", { requestId: id, providerId: p.id, kind: "prompt", input: inputOf(S.draft), confirmCloud: p.location === "cloud" });
    if (out.aborted) S.gen = { busy: false, error: "Stopped. Your text is unchanged.", live: "" };
    else {
      setDraft((d) => applyGenerated(d, out.text, { name: out.model.name, model: out.model.model, location: out.model.location }));
      S.gen = { busy: false, error: "", live: "" };
    }
  } catch (error) {
    S.gen = { busy: false, error: error.message, live: "" };
  }
  S.requestId = "";
  if (current() === "builder") paintAll();
}

async function savePrompt(asNew) {
  const record = toSavedPrompt(S.draft, (S.naming ?? S.draft.savedName ?? "").trim() || S.draft.idea.slice(0, 60) || "Untitled prompt");
  try {
    if (S.draft.savedId && !asNew) {
      await api("update", { coll: "prompts", id: S.draft.savedId, patch: record });
      setDraft((d) => ({ ...d, savedName: record.name, generatedText: d.text }));
      toast("Changes saved.");
    } else {
      const made = await api("create", { coll: "prompts", record });
      setDraft((d) => ({ ...d, savedId: made.id, savedName: made.name, generatedText: d.text }));
      toast("Prompt saved.");
    }
    S.naming = null;
    await refresh();
  } catch (error) {
    toast(error.message);
  }
  paintAll();
}

async function saveFusion(name, styles, overrides, description = "", notes = "") {
  const { members } = resolveFusion(styles, overrides);
  const shares = normaliseWeights(styles.map((s) => s.weight));
  await api("create", {
    coll: "fusions",
    record: { name: name.trim() || fusionTitle(members), styles: styles.map((s, i) => ({ name: s.name, weight: shares[i], note: s.note || "" })), overrides: overrides || {}, roles: members.map((m) => ({ name: m.name, controls: m.controls })), description, notes }
  });
  await refresh();
}

async function loadFigmaStatus() {
  S.figma.status = null;
  try {
    S.figma.status = await api("figma-status");
  } catch (error) {
    S.figma.status = { error: error.message };
  }
  if (current() === "builder" && S.step === "figma") paintAll();
}

async function pollFigma(id) {
  try {
    const job = await api("figma-poll", { id, since: S.figma.since });
    S.figma.since = job.total;
    S.figma.events.push(...job.events);
    S.figma.job = job;
    if (job.status === "running" || (job.outcome?.url && !job.saved && job.status !== "failed")) S.figma.timer = setTimeout(() => pollFigma(id), 1200);
    else await refresh();
  } catch (error) {
    S.figma.error = error.message;
  }
  if (current() === "builder" && S.step === "figma") paintAll();
}

async function runFigma() {
  S.figma.error = "";
  S.figma.events = [];
  S.figma.since = 0;
  try {
    let promptId = S.draft.savedId;
    if (needsSave()) {
      const record = toSavedPrompt(S.draft, S.draft.savedName || S.draft.idea.slice(0, 60) || "Untitled prompt");
      if (S.draft.savedId) await api("update", { coll: "prompts", id: S.draft.savedId, patch: record });
      else {
        const made = await api("create", { coll: "prompts", record });
        promptId = made.id;
        setDraft((d) => ({ ...d, savedId: made.id, savedName: made.name }));
      }
      setDraft((d) => ({ ...d, generatedText: d.text }));
    }
    const job = await api("figma-start", { agentId: "codex", approved: true, prompt: S.draft.text, promptId, target: figmaTarget() });
    S.figma.job = job;
    paintAll();
    pollFigma(job.id);
  } catch (error) {
    S.figma.error = error.message;
    paintAll();
  }
}

function goStyle(id) {
  S.styleId = id;
  if (current() !== "glossary") switchTool("glossary");
  paintAll();
  el.stage.scrollTo({ top: 0 });
}

function goStep(step) {
  S.step = step;
  if (step === "figma" && !S.figma.status) loadFigmaStatus();
  paintAll();
  el.stage.scrollTo({ top: 0 });
}

const paintAll = () => paint();

const ACT = {
  "open-url": (url) => api("open-url", { url }).catch((e) => toast(e.message)),
  style: (id) => goStyle(id),
  "style-from-builder": (id) => id && goStyle(id),
  grid: () => {
    S.styleId = "";
    paintAll();
  },
  "clear-search": () => {
    S.q = "";
    S.family = "";
    keep("sf.q", "");
    keep("sf.family", "");
    paintAll();
  },
  "add-style": (name) => {
    addToBuilder(name);
    paintAll();
  },
  "open-builder": () => switchTool("builder"),
  step: (s) => goStep(s),
  seg: (arg) => {
    const [key, value] = arg.split("|");
    if (key === "deliverable") setDraft((d) => ({ ...d, deliverable: value }));
    if (key === "surpriseSource") {
      S.surprise.source = value;
      S.surprise.error = "";
    }
    paintAll();
  },
  write: () => writePrompt(),
  "surprise-open": () => {
    S.surprise = { source: "glossary", providerId: S.lib.settings.defaultProvider, round: 0, modelDirs: null, busy: false, error: "" };
    paintAll();
  },
  "surprise-close": () => {
    S.surprise = null;
    paintAll();
  },
  "surprise-round": () => {
    S.surprise.round += 1;
    sync();
  },
  "surprise-ask": async () => {
    const sp = S.surprise;
    const p = provider(sp.providerId);
    sp.busy = true;
    sp.error = "";
    sp.modelDirs = null;
    paintAll();
    try {
      const out = await api("generate", { requestId: uuid(), providerId: sp.providerId, kind: "directions", input: inputOf(S.draft), confirmCloud: p.location === "cloud" });
      sp.modelDirs = out.directions || null;
    } catch (error) {
      sp.error = error.message;
    }
    sp.busy = false;
    if (S.surprise === sp && current() === "builder") paintAll();
  },
  "dir-write": (i) => useDirection(S.surprise.shown[Number(i)], true),
  "dir-use": (i) => useDirection(S.surprise.shown[Number(i)], false),
  "dir-save": async (i) => {
    const d = S.surprise.shown[Number(i)];
    try {
      await saveFusion(d.name, d.styles.map((s) => ({ name: s.name, weight: s.weight, note: "" })), {}, d.rationale, d.risk);
      toast("Direction saved as a fusion.");
    } catch (error) {
      toast(error.message);
    }
    paintAll();
  },
  "remove-style": (i) => {
    setDraft((d) => {
      const name = d.styles[Number(i)].name;
      const overrides = Object.fromEntries(Object.entries(d.overrides || {}).filter(([, v]) => v !== name));
      return { ...d, styles: d.styles.filter((_, j) => j !== Number(i)), overrides };
    });
    paintAll();
  },
  "pick-open": () => {
    S.picking = true;
    S.pickQ = "";
    paintAll();
    root.builder.querySelector('[data-k="pickQ"]')?.focus();
  },
  "pick-close": () => {
    S.picking = false;
    paintAll();
  },
  pick: (name) => {
    setDraft((d) => ({ ...d, styles: [...d.styles, { name, weight: d.styles.length ? Math.round(100 / (d.styles.length + 1)) : 100, note: "" }] }));
    S.picking = false;
    paintAll();
  },
  pin: (arg) => {
    const [dim, name] = arg.split("|");
    setDraft((d) => {
      const o = { ...(d.overrides || {}) };
      if (o[dim] === name) delete o[dim];
      else o[dim] = name;
      return { ...d, overrides: o };
    });
    sync();
  },
  "fusion-name": () => {
    S.savingFusion = "";
    paintAll();
    root.builder.querySelector('[data-k="fusionName"]')?.focus();
  },
  "fusion-cancel": () => {
    S.savingFusion = null;
    paintAll();
  },
  "fusion-save": async () => {
    try {
      await saveFusion(S.savingFusion || "", S.draft.styles, S.draft.overrides);
      S.savingFusion = null;
      toast("Fusion saved.");
    } catch (error) {
      toast(error.message);
    }
    paintAll();
  },
  "pending-replace": () => {
    setDraft((d) => ({ ...applyGenerated(d, d.pendingText, { name: "Glossary draft", location: "local" }), pendingText: undefined }));
    paintAll();
  },
  "pending-keep": () => {
    setDraft((d) => ({ ...d, pendingText: undefined }));
    paintAll();
  },
  ask: (kind) => {
    if (isEdited(S.draft)) {
      S.confirm = kind;
      paintAll();
    } else if (kind === "model") runModel();
    else runGlossary();
  },
  "confirm-yes": () => {
    const kind = S.confirm;
    S.confirm = null;
    if (kind === "model") runModel();
    else runGlossary();
  },
  "confirm-no": () => {
    S.confirm = null;
    paintAll();
  },
  "gen-stop": () => api("generate-cancel", { requestId: S.requestId }).catch(() => {}),
  restore: () => {
    setDraft(restorePrevious);
    paintAll();
  },
  copy: async () => {
    await window.reprokit.copyText(S.draft.text);
    toast("Prompt copied.");
  },
  "name-open": () => {
    S.naming = S.draft.savedName || "";
    paintAll();
    root.builder.querySelector('[data-k="promptName"]')?.focus();
  },
  "name-cancel": () => {
    S.naming = null;
    paintAll();
  },
  save: () => savePrompt(false),
  "save-new": () => savePrompt(true),
  "figma-verify": async () => {
    S.figma.check = { busy: true, message: "", ok: null };
    paintAll();
    try {
      const r = await api("figma-verify");
      S.figma.check = { busy: false, message: r.message, ok: r.ok };
      await refresh();
    } catch (error) {
      S.figma.check = { busy: false, message: error.message, ok: false };
    }
    if (current() === "builder") paintAll();
  },
  "figma-cancel": () => S.figma.job && api("figma-cancel", { id: S.figma.job.id }).catch(() => {}),
  "cfg-toggle": () => {
    S.cfgOpen = !S.cfgOpen;
    paintAll();
  },
  "cfg-key-save": async () => {
    if (!S.cfgKey.trim()) return toast("Paste a key first.");
    try {
      await api("provider-key", { id: S.cfgProvider, key: S.cfgKey });
      S.cfgKey = "";
      await refresh();
      toast("Key stored in the Keychain.");
    } catch (error) {
      toast(error.message);
    }
    paintAll();
  },
  "cfg-key-remove": async () => {
    await api("provider-key", { id: S.cfgProvider, key: null }).catch((e) => toast(e.message));
    await refresh();
    paintAll();
  },
  "cfg-test": async () => {
    S.cfgTest = { busy: true };
    paintAll();
    try {
      const r = await api("provider-test", { id: S.cfgProvider });
      S.cfgTest = { busy: false, ok: r.ok, message: r.message };
    } catch (error) {
      S.cfgTest = { busy: false, ok: false, message: error.message };
    }
    paintAll();
  },
  import: async () => {
    try {
      const added = await api("import");
      if (!added) return;
      await refresh();
      toast(`Imported ${added.prompts} prompts, ${added.fusions} fusions, ${added.figmaResults} Figma results.`);
    } catch (error) {
      toast(error.message);
    }
    paintAll();
  },
  "reveal-data": () => api("reveal-data").catch(() => {})
};

function useDirection(d, thenWrite) {
  if (!d) return;
  setDraft((x) => {
    const next = { ...x, styles: d.styles.map((s) => ({ name: s.name, weight: s.weight, note: "" })), overrides: {} };
    if (!thenWrite) return next;
    return applyGenerated(next, buildPrompt(inputOf(next)), { name: "Glossary draft", location: "local" });
  });
  if (thenWrite) {
    S.step = "prompt";
  } else {
    S.surprise = null;
    toast(`${d.name} is now in the Builder. Adjust the styles and weights on the right.`);
  }
  paintAll();
}

// Text and range inputs: state only, then the light refresh.
function onInput(target) {
  const k = target.dataset.k;
  const v = target.value;
  if (k === "q") {
    S.q = v;
    keep("sf.q", v);
    clearTimeout(onInput.timer);
    onInput.timer = setTimeout(() => {
      if (current() === "glossary" && !S.styleId) repaint(root.stage, glossaryGrid());
      refreshFoot();
    }, 120);
    return;
  }
  if (k.startsWith("d.")) {
    const field = k.slice(2);
    if (field === "text" && S.gen.busy) return;
    setDraft((d) => ({ ...d, [field]: v }));
  } else if (k.startsWith("w.")) {
    const i = Number(k.slice(2));
    setDraft((d) => ({ ...d, styles: d.styles.map((s, j) => (j === i ? { ...s, weight: Number(v) } : s)) }));
    target.style.setProperty("--fill", `${Number(v)}%`);
    syncMembers();
  } else if (k.startsWith("n.")) {
    const i = Number(k.slice(2));
    setDraft((d) => ({ ...d, styles: d.styles.map((s, j) => (j === i ? { ...s, note: v } : s)) }));
    return;
  } else if (k === "pickQ") S.pickQ = v;
  else if (k === "fusionName") S.savingFusion = v;
  else if (k === "promptName") S.naming = v;
  else if (k === "t.name" || k === "t.url") {
    figmaTarget();
    S.figma.target = { ...S.figma.target, [k.slice(2)]: v };
    S.figma.agree = false;
  } else if (k === "cfg.key") {
    S.cfgKey = v;
    return;
  } else return;
  sync();
}

// Selects, radios, checkboxes and committed text settings.
async function onChange(target) {
  const k = target.dataset.k;
  const v = target.type === "checkbox" ? target.checked : target.value;
  if (k === "family" || k === "sort") {
    S[k] = v;
    keep(`sf.${k}`, v);
    paintAll();
  } else if (k === "openSaved") {
    const saved = S.lib.prompts.find((p) => p.id === v);
    if (saved) {
      setDraft(draftFromSaved(saved));
      S.step = saved.text ? "prompt" : "brief";
      toast(`Opened “${saved.name}”.`);
    }
    paintAll();
  } else if (k === "useFusion") {
    const f = S.lib.fusions.find((x) => x.id === v);
    if (f) setDraft((d) => ({ ...d, styles: f.styles.map((s) => ({ ...s })), overrides: f.overrides || {} }));
    paintAll();
  } else if (k === "provider") {
    S.providerId = v;
    paintAll();
  } else if (k === "surpriseProvider") {
    S.surprise.providerId = v;
    paintAll();
  } else if (k === "t.kind") {
    const settings = S.lib.settings;
    S.figma.target = { ...figmaTarget(), kind: v, url: v === "draft-area" ? settings.figmaDraftFileUrl : v === "new-page" ? "" : S.figma.target.url };
    S.figma.agree = false;
    paintAll();
  } else if (k === "agree") {
    S.figma.agree = v;
    sync();
  } else if (k === "cfg.provider") {
    S.cfgProvider = v;
    S.cfgTest = null;
    S.cfgKey = "";
    paintAll();
  } else if (k === "cfg.default") {
    await api("settings", { patch: { defaultProvider: v } }).catch((e) => toast(e.message));
    await refresh();
    S.providerId = v;
    paintAll();
  } else if (k === "cfg.target") {
    await api("settings", { patch: { figmaDefaultTarget: v } }).catch((e) => toast(e.message));
    await refresh();
  } else if (k === "cfg.baseUrl" || k === "cfg.model" || k === "cfg.maxTokens") {
    // Committed on blur. No repaint here: the click that caused the blur must still land.
    const field = k.slice(4);
    const value = field === "maxTokens" ? Number(v) || undefined : v.trim();
    try {
      const updated = await api("provider-update", { id: S.cfgProvider, patch: { [field]: value } });
      S.lib.providers = S.lib.providers.map((p) => (p.id === updated.id ? updated : p));
      toast(`${updated.name} updated.`);
    } catch (error) {
      toast(error.message);
    }
  } else if (k === "cfg.figmaModel" || k === "cfg.draftUrl") {
    const patch = k === "cfg.figmaModel" ? { figmaAgentModel: v.trim() } : { figmaDraftFileUrl: v.trim() };
    await api("settings", { patch }).catch((e) => toast(e.message));
    await refresh();
    toast("Saved.");
  }
}

for (const node of [root.stage, root.glossary, root.builder]) {
  node.addEventListener("click", (event) => {
    const button = event.target.closest("[data-act]");
    if (!button || !node.contains(button) || button.disabled) return;
    event.preventDefault();
    const fn = ACT[button.dataset.act];
    if (fn) fn(button.dataset.arg, button);
  });
  node.addEventListener("input", (event) => {
    if (event.target.dataset?.k && !["SELECT"].includes(event.target.tagName) && !["radio", "checkbox"].includes(event.target.type)) onInput(event.target);
  });
  node.addEventListener("change", (event) => {
    const t = event.target;
    if (!t.dataset?.k) return;
    if (t.tagName === "SELECT" || t.type === "radio" || t.type === "checkbox" || t.dataset.k.startsWith("cfg.")) onChange(t);
  });
  node.addEventListener("keydown", (event) => {
    if (event.target.dataset?.k !== "pickQ") return;
    if (event.key === "Escape") ACT["pick-close"]();
    if (event.key === "Enter") {
      const first = searchStyles(S.pickQ).find((s) => !S.draft.styles.some((x) => x.name === s.name));
      if (first) ACT.pick(first.name);
    }
  });
}

// ← and → move through the glossary on a style page; Escape returns to all styles.
document.addEventListener("keydown", (event) => {
  if (current() !== "glossary" || !S.styleId || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select")) return;
  const s = styleById(S.styleId);
  if (!s) return;
  const { prev, next } = neighbours(s);
  if (event.key === "ArrowLeft") goStyle(prev.id);
  if (event.key === "ArrowRight") goStyle(next.id);
  if (event.key === "Escape") ACT.grid();
});

// Streaming text from a model goes straight into the read-only prompt box.
window.reprokit.onStyleFoundryEvent((event) => {
  if (!S.requestId || event.requestId !== S.requestId) return;
  if (event.type === "text") {
    S.gen.live = event.text;
    S.gen.reasoning = false;
  }
  if (event.type === "status") S.gen.reasoning = true;
  const box = root.stage.querySelector('[data-k="d.text"]');
  if (box && S.gen.busy) {
    const p = provider(S.providerId);
    box.value = S.gen.live || (S.gen.reasoning ? `${p?.name} is reasoning before it writes. Local models can take a minute or two.` : "Waiting for the model…");
    box.scrollTop = box.scrollHeight;
  }
});

/* ---------- hooks for app.js ---------- */

window.StyleFoundry = {
  renderStage(toolId) {
    if (S.shown !== toolId) paintAll();
  },
  foot(toolId) {
    if (!S.lib) return { label: toolId === "glossary" ? "Random style" : "Write prompt", disabled: true, left: S.loadError ? "Could not start" : "Loading…", right: "", hint: "" };
    return toolId === "glossary" ? glossaryFoot() : builderFoot();
  },
  run(toolId) {
    if (!S.lib) return;
    if (toolId === "glossary") {
      const s = S.styleId && styleById(S.styleId);
      if (!s) return goStyle(STYLES[Math.floor(Math.random() * STYLES.length)].id);
      if (S.draft.styles.some((x) => x.name === s.name)) return switchTool("builder");
      addToBuilder(s.name);
      return paintAll();
    }
    if (S.step === "prompt") return goStep("figma");
    if (S.step === "figma") return figmaRunning() ? ACT["figma-cancel"]() : runFigma();
    return writePrompt();
  }
};

refresh().then((lib) => {
  if (lib?.draft) S.draft = { ...emptyDraft(), ...lib.draft };
  S.providerId = lib?.settings.defaultProvider || "";
  S.cfgProvider = S.providerId;
  S.shown = "";
  if (activeTool().view) paintAll();
});
