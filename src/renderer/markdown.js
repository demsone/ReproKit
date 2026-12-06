/* Markdown writer (Dev). A plain-text editor with a live preview, open/save through the preload
   bridge, copy as Markdown or rich text, paste, starter templates, and an AI writer that uses the
   same ChatGPT and Venice services as Retouch's Enhance prompt.

   Loaded after app.js, so its globals (state, activeTool, renderTicketFoot, setStatusText, $) are
   available. The preview is a sandboxed iframe: scripts in a document never run. */

(() => {
  const api = async (channel, payload) => {
    const res = await window.reprokit.markdown(channel, payload);
    if (!res?.ok) throw new Error(res?.error || "Something went wrong.");
    return res.data;
  };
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
      /* a convenience only */
    }
  };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const MD_FILE = /\.(md|markdown|mdown|mkd|mdx|txt)$/i;
  const baseName = (p) => String(p || "").split("/").pop();
  const dirName = (p) => String(p || "").split("/").slice(0, -1).join("/");
  const words = (text) => (String(text).match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;

  const ui = {
    view: $("#mdView"),
    name: $("#mdName"),
    state: $("#mdState"),
    panes: $("#mdPanes"),
    text: $("#mdText"),
    preview: $("#mdPreview"),
    status: $("#mdStatus"),
    mode: $("#mdMode"),
    modeHint: $("#mdModeHint"),
    briefLabel: $("#mdBriefLabel"),
    brief: $("#mdBrief"),
    service: $("#mdService"),
    model: $("#mdModel"),
    place: $("#mdPlace"),
    write: $("#mdWrite"),
    stop: $("#mdStop"),
    note: $("#mdWriteNote"),
    templates: $("#mdTemplates"),
    recentField: $("#mdRecentField"),
    recent: $("#mdRecent")
  };

  const saved = local("md.doc", null);
  const S = {
    path: saved?.path || "",
    savedText: saved?.savedText ?? "",
    savedAt: saved?.savedAt || 0,
    view: local("md.view", "split"),
    recent: local("md.recent", []),
    writers: null,
    writersError: "",
    busy: false,
    started: 0,
    confirm: "",
    confirmTimer: null,
    lastDir: local("md.dir", "")
  };
  ui.text.value = saved?.text ?? "";

  /* ---------- document ---------- */

  const text = () => ui.text.value;
  const dirty = () => text() !== S.savedText;
  const docName = () => (S.path ? baseName(S.path) : suggestedName());

  function suggestedName() {
    const title = text().match(/^\s*#\s+(.+)$/m)?.[1] || "";
    const slug = title.replace(/[`*_[\]#<>:"/\\|?]/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
    return `${slug || "Untitled"}.md`;
  }

  let persistTimer = null;
  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => keep("md.doc", { path: S.path, text: text(), savedText: S.savedText, savedAt: S.savedAt }), 300);
  }

  function load(doc) {
    S.path = doc.path || "";
    S.savedText = doc.text ?? "";
    S.savedAt = doc.path ? Date.now() : 0;
    ui.text.value = doc.text ?? "";
    ui.text.setSelectionRange(0, 0);
    ui.text.scrollTop = 0;
    if (doc.path) remember(doc.path);
    persist();
    refresh();
    ui.text.focus();
  }

  function remember(filePath) {
    S.recent = [filePath, ...S.recent.filter((p) => p !== filePath)].slice(0, 8);
    S.lastDir = dirName(filePath);
    keep("md.recent", S.recent);
    keep("md.dir", S.lastDir);
    renderRecent();
  }

  // Replacing an edited document takes a second click within a few seconds.
  function guarded(key, label, fn) {
    if (!dirty() || !text().trim() || S.confirm === key) {
      clearTimeout(S.confirmTimer);
      S.confirm = "";
      renderBar();
      return fn();
    }
    S.confirm = key;
    renderBar();
    setStatusText(`${docName()} has unsaved changes. Click ${label} again to discard them.`);
    clearTimeout(S.confirmTimer);
    S.confirmTimer = setTimeout(() => {
      S.confirm = "";
      renderBar();
    }, 4000);
  }

  function newDoc(body = "") {
    guarded("new", "New", () => load({ path: "", text: body }));
  }

  function openDoc() {
    guarded("open", "Open", async () => {
      try {
        const doc = await api("open", { defaultPath: S.lastDir || undefined });
        if (doc) {
          load(doc);
          setStatusText(`Opened ${doc.name}.`);
        }
      } catch (err) {
        setStatusText(err.message);
      }
    });
  }

  function openPath(filePath) {
    guarded(`open:${filePath}`, "it", async () => {
      try {
        const doc = await api("read", { path: filePath });
        load(doc);
        setStatusText(`Opened ${doc.name}.`);
      } catch (err) {
        S.recent = S.recent.filter((p) => p !== filePath);
        keep("md.recent", S.recent);
        renderRecent();
        setStatusText(`Could not open ${baseName(filePath)}: ${err.message}`);
      }
    });
  }

  async function save(saveAs = false) {
    try {
      const out = await api("save", { path: S.path, text: text(), saveAs, suggestedName: suggestedName(), defaultDir: S.lastDir || undefined });
      if (!out) return;
      S.path = out.path;
      S.savedText = text().endsWith("\n") || !text() ? text() : `${text()}\n`;
      if (S.savedText !== text()) {
        const { selectionStart: a, selectionEnd: b } = ui.text;
        ui.text.value = S.savedText;
        ui.text.setSelectionRange(a, b);
      }
      S.savedAt = Date.now();
      remember(out.path);
      persist();
      refresh();
      setStatusText(`Saved ${out.name}.`);
    } catch (err) {
      setStatusText(`Could not save: ${err.message}`);
    }
  }

  /* ---------- editing ---------- */

  // insertText keeps the textarea's own undo (⌘Z) working.
  function insert(start, end, value, selStart = start + value.length, selEnd = selStart) {
    ui.text.focus();
    ui.text.setSelectionRange(start, end);
    if (!document.execCommand("insertText", false, value)) ui.text.setRangeText(value, start, end, "end");
    ui.text.setSelectionRange(selStart, selEnd);
    onInput();
  }

  function wrap(before, after = before, placeholder = "text") {
    const { selectionStart: a, selectionEnd: b } = ui.text;
    const sel = text().slice(a, b);
    if (sel && sel.startsWith(before) && sel.endsWith(after) && sel.length >= before.length + after.length) {
      const inner = sel.slice(before.length, sel.length - after.length);
      return insert(a, b, inner, a, a + inner.length);
    }
    const body = sel || placeholder;
    insert(a, b, `${before}${body}${after}`, a + before.length, a + before.length + body.length);
  }

  function lineRange() {
    const v = text();
    const { selectionStart: a, selectionEnd: b } = ui.text;
    const start = v.lastIndexOf("\n", a - 1) + 1;
    let end = v.indexOf("\n", b > a && v[b - 1] === "\n" ? b - 1 : b);
    if (end < 0) end = v.length;
    return { start, end, lines: v.slice(start, end).split("\n") };
  }

  function prefixLines(make, strip) {
    const { start, end, lines } = lineRange();
    const all = lines.every((line, i) => !line.trim() || strip.test(line));
    const next = all ? lines.map((line) => line.replace(strip, "")) : lines.map((line, i) => (line.trim() || lines.length === 1 ? make(i) + line.replace(strip, "") : line));
    const value = next.join("\n");
    insert(start, end, value, start, start + value.length);
  }

  function heading(level) {
    const { start, end, lines } = lineRange();
    const mark = `${"#".repeat(level)} `;
    const value = lines.map((line) => (line.startsWith(mark) ? line.slice(mark.length) : mark + line.replace(/^#{1,6}\s+/, ""))).join("\n");
    insert(start, end, value, start + value.length);
  }

  function block(value) {
    const { selectionStart: a, selectionEnd: b } = ui.text;
    const v = text();
    const before = a === 0 || v.slice(0, a).endsWith("\n\n") ? "" : v.slice(0, a).endsWith("\n") ? "\n" : "\n\n";
    const after = v.slice(b).startsWith("\n") ? "\n" : "\n\n";
    insert(a, b, `${before}${value}${after}`);
  }

  const FORMAT = {
    h1: () => heading(1),
    h2: () => heading(2),
    h3: () => heading(3),
    bold: () => wrap("**"),
    italic: () => wrap("*"),
    strike: () => wrap("~~"),
    code: () => wrap("`", "`", "code"),
    link: () => {
      const { selectionStart: a, selectionEnd: b } = ui.text;
      const sel = text().slice(a, b);
      if (/^https?:\/\/\S+$/.test(sel)) return insert(a, b, `[link](${sel})`, a + 1, a + 5);
      const label = sel || "link text";
      insert(a, b, `[${label}](https://)`, a + label.length + 3, a + label.length + 11);
    },
    ul: () => prefixLines(() => "- ", /^\s*[-*+]\s+(\[[ xX]\]\s+)?/),
    ol: () => prefixLines((i) => `${i + 1}. `, /^\s*\d+[.)]\s+/),
    task: () => prefixLines(() => "- [ ] ", /^\s*[-*+]\s+\[[ xX]\]\s+/),
    quote: () => prefixLines(() => "> ", /^>\s?/),
    fence: () => {
      const { selectionStart: a, selectionEnd: b } = ui.text;
      const sel = text().slice(a, b);
      const v = text();
      const lead = a === 0 || v[a - 1] === "\n" ? "" : "\n";
      const body = sel || "";
      insert(a, b, `${lead}\`\`\`\n${body}${body.endsWith("\n") || !body ? "" : "\n"}\`\`\`\n`, a + lead.length + 3);
    },
    table: () => block("| Column | Column |\n| --- | --- |\n| Cell | Cell |"),
    hr: () => block("---")
  };

  // Enter continues a list or quote; Enter on an empty item ends it.
  function continueList(event) {
    const { selectionStart: a, selectionEnd: b } = ui.text;
    if (a !== b) return;
    const v = text();
    const start = v.lastIndexOf("\n", a - 1) + 1;
    const line = v.slice(start, a);
    const m = line.match(/^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> )/);
    if (!m) return;
    event.preventDefault();
    if (line.trim() === m[2].trim()) return insert(start, a, "");
    let marker = m[2];
    if (m[3]) marker = `${Number(m[3]) + 1}${m[4]} `;
    else if (/\[[xX]\]/.test(marker)) marker = marker.replace(/\[[xX]\]/, "[ ]");
    insert(a, a, `\n${m[1]}${marker}`);
  }

  function indent(event) {
    event.preventDefault();
    const { selectionStart: a, selectionEnd: b } = ui.text;
    if (a === b && !event.shiftKey) {
      const v = text();
      const start = v.lastIndexOf("\n", a - 1) + 1;
      if (!/^\s*([-*+]|\d+[.)])\s/.test(v.slice(start))) return insert(a, a, "  ");
    }
    const { start, end, lines } = lineRange();
    const value = lines.map((line) => (event.shiftKey ? line.replace(/^ {1,2}|^\t/, "") : `  ${line}`)).join("\n");
    insert(start, end, value, start, start + value.length);
  }

  /* ---------- preview ---------- */

  function previewCss() {
    const css = getComputedStyle(document.documentElement);
    const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    return `
      :root { color-scheme: ${document.documentElement.dataset.theme === "light" ? "light" : "dark"}; }
      html, body { margin: 0; background: ${v("--sunken", "#161614")}; color: ${v("--ink", "#ece3d0")}; }
      body { padding: 22px 26px 60px; font: 15px/1.6 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif; overflow-wrap: break-word; }
      body > :first-child { margin-top: 0; }
      h1, h2, h3, h4, h5, h6 { margin: 1.4em 0 0.5em; line-height: 1.25; font-weight: 700; }
      h1 { font-size: 1.9em; } h2 { font-size: 1.45em; padding-bottom: 0.25em; border-bottom: 1px solid ${v("--line-soft", "#33302a")}; } h3 { font-size: 1.2em; } h4, h5, h6 { font-size: 1em; }
      p, ul, ol, blockquote, pre, table { margin: 0 0 1em; }
      ul, ol { padding-left: 1.6em; } li + li { margin-top: 0.2em; }
      li:has(> input[type="checkbox"]) { list-style: none; margin-left: -1.4em; }
      input[type="checkbox"] { margin: 0 0.5em 0 0; vertical-align: -1px; }
      a { color: ${v("--cyan", "#36a9a1")}; }
      code { font: 0.88em/1.4 "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace; padding: 0.12em 0.35em; border-radius: 3px; background: ${v("--raised", "#292824")}; }
      pre { padding: 12px 14px; overflow-x: auto; border-radius: 4px; background: ${v("--panel", "#1d1c1a")}; border: 1px solid ${v("--line-soft", "#33302a")}; }
      pre code { padding: 0; background: none; }
      blockquote { margin-left: 0; padding: 0.1em 1em; border-left: 3px solid ${v("--line", "#48443c")}; color: ${v("--muted", "#aaa08c")}; }
      hr { border: 0; border-top: 1px solid ${v("--line", "#48443c")}; margin: 1.6em 0; }
      table { border-collapse: collapse; display: block; overflow-x: auto; }
      th, td { padding: 6px 12px; border: 1px solid ${v("--line", "#48443c")}; text-align: left; }
      th { background: ${v("--panel", "#1d1c1a")}; }
      img { max-width: 100%; }
      .md-empty { color: ${v("--dim", "#756d60")}; }`;
  }

  function toHtml(md) {
    try {
      return window.marked.parse(md, { gfm: true, breaks: false, async: false });
    } catch (err) {
      return `<pre>${esc(err.message)}</pre>`;
    }
  }

  let previewTimer = null;
  let previewReady = false;
  function renderPreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      if (S.view === "write" || ui.view.hidden) return;
      const html = text().trim() ? toHtml(text()) : '<p class="md-empty">The preview shows up here.</p>';
      const base = S.path ? `<base href="file://${encodeURI(dirName(S.path))}/">` : "";
      const doc = ui.preview.contentDocument;
      // Same document after the first load: swap the body so the scroll position stays.
      if (previewReady && doc?.body && doc.querySelector("base")?.getAttribute("href") === (base.match(/href="([^"]*)"/)?.[1] ?? null)) {
        doc.getElementById("md-style").textContent = previewCss();
        doc.body.innerHTML = html;
        return;
      }
      previewReady = false;
      ui.preview.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8">${base}<style id="md-style">${previewCss()}</style></head><body>${html}</body></html>`;
    }, 120);
  }

  ui.preview.addEventListener("load", () => {
    const doc = ui.preview.contentDocument;
    if (!doc) return;
    previewReady = true;
    syncScroll();
    // Links do nothing in the preview, apart from jumps inside the document.
    doc.addEventListener("click", (event) => {
      const a = event.target.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href") || "";
      if (href.startsWith("#")) return;
      event.preventDefault();
      setStatusText(href ? `Link: ${href}` : "");
    });
  });

  function syncScroll() {
    if (S.view !== "split") return;
    const doc = ui.preview.contentDocument?.scrollingElement;
    if (!doc) return;
    const max = ui.text.scrollHeight - ui.text.clientHeight;
    const ratio = max > 0 ? ui.text.scrollTop / max : 0;
    doc.scrollTop = ratio * (doc.scrollHeight - doc.clientHeight);
  }

  /* ---------- AI writer ---------- */

  const MODES = {
    document: { label: "What should it write?", hint: "A finished Markdown document from your brief: a README, notes, a brief, docs.", placeholder: "A README for ReproKit: what it does, the tools in each group, how to run and build it." },
    prompt: { label: "What is the agent's job?", hint: "A prompt or instruction file for an agent (Claude Code, Codex, ChatGPT): goal, context, steps, constraints, done when.", placeholder: "Have Claude Code add a Markdown export to the Handoff pack. Plain JS, Electron, no tests. Keep originals untouched." },
    improve: { label: "How should it change? (optional)", hint: "Rewrites the document, or only the selected text. Leave the box empty to tidy spelling, structure and wording.", placeholder: "Shorter, friendlier, and turn the steps into a numbered list." }
  };

  function renderMode() {
    const m = MODES[ui.mode.value] || MODES.document;
    ui.briefLabel.textContent = m.label;
    ui.modeHint.textContent = m.hint;
    ui.brief.placeholder = m.placeholder;
    renderWriteButton();
  }

  async function loadWriters(force = false) {
    if (S.writers && !force) return;
    try {
      S.writers = await api("writers");
      S.writersError = "";
    } catch (err) {
      S.writers = [];
      S.writersError = err.message;
    }
    renderServices();
  }

  function renderServices() {
    const list = S.writers || [];
    const want = local("md.service", "codex");
    ui.service.replaceChildren(
      ...(list.length ? list : [{ id: "", name: S.writersError ? "Unavailable" : "Loading…" }]).map((w) => {
        const o = new Option(w.name, w.id);
        return o;
      })
    );
    const usable = list.find((w) => w.id === want && !w.error) || list.find((w) => !w.error) || list.find((w) => w.id === want) || list[0];
    if (usable) ui.service.value = usable.id;
    renderModels();
  }

  function renderModels() {
    const w = (S.writers || []).find((x) => x.id === ui.service.value);
    const models = w?.models || [];
    const want = local(`md.model.${w?.id}`, w?.defaultModel || "");
    ui.model.replaceChildren(...(models.length ? models.map((m) => new Option(m.name, m.id)) : [new Option("—", "")]));
    if (models.some((m) => m.id === want)) ui.model.value = want;
    ui.model.disabled = !models.length;
    renderWriteButton();
  }

  function writer() {
    return (S.writers || []).find((x) => x.id === ui.service.value);
  }

  function renderWriteButton() {
    const w = writer();
    const mode = ui.mode.value;
    ui.write.textContent = S.busy ? `Writing with ${w?.name || "AI"}…` : mode === "improve" ? `Improve with ${w?.name || "AI"}` : `Write with ${w?.name || "AI"}`;
    const missing = mode === "improve" ? !text().trim() : !ui.brief.value.trim();
    ui.write.disabled = S.busy || !w || Boolean(w.error) || missing;
    ui.stop.hidden = !S.busy;
    ui.service.disabled = S.busy;
    ui.model.disabled = S.busy || !(w?.models || []).length;
    ui.place.closest(".field").hidden = mode === "improve";
    if (!S.busy && w?.error) showNote(w.error, "bad");
    else if (!S.busy && S.writersError) showNote(S.writersError, "bad");
    else if (!S.busy && ui.note.dataset.tone === "bad" && ui.note.dataset.kind === "service") showNote("");
  }

  function showNote(message, tone = "", kind = "service") {
    ui.note.hidden = !message;
    ui.note.textContent = message || "";
    ui.note.className = `md-note${tone ? ` ${tone}` : ""}`;
    ui.note.dataset.tone = tone;
    ui.note.dataset.kind = kind;
  }

  let tick = null;
  async function runWriter() {
    const w = writer();
    if (!w || S.busy) return;
    const mode = ui.mode.value;
    const { selectionStart: a, selectionEnd: b } = ui.text;
    const selection = mode === "improve" && b > a ? { a, b } : null;
    const documentText = selection ? text().slice(a, b) : text();
    S.busy = true;
    S.started = Date.now();
    renderWriteButton();
    renderBar();
    showNote(`${w.name} is writing. ChatGPT can take half a minute or more.`, "", "run");
    clearInterval(tick);
    tick = setInterval(() => showNote(`${w.name} is writing… ${Math.round((Date.now() - S.started) / 1000)} s`, "", "run"), 1000);
    try {
      const out = await api("write", { mode, brief: ui.brief.value, document: documentText, service: w.id, model: ui.model.value });
      const result = out.text;
      ui.text.readOnly = false; // insertText (and so ⌘Z) does nothing in a read-only field
      if (mode === "improve") {
        if (selection) insert(selection.a, selection.b, result, selection.a, selection.a + result.length);
        else insert(0, text().length, result, 0, 0);
      } else {
        const place = text().trim() ? ui.place.value : "replace";
        if (place === "replace") insert(0, text().length, result, 0, 0);
        else if (place === "end") {
          const v = text();
          const sep = !v ? "" : v.endsWith("\n\n") ? "" : v.endsWith("\n") ? "\n" : "\n\n";
          insert(v.length, v.length, `${sep}${result}\n`);
        } else insert(a, b, result);
      }
      ui.text.scrollTop = mode === "improve" || ui.place.value === "replace" ? 0 : ui.text.scrollTop;
      showNote(`Written by ${w.name}${out.model ? ` · ${out.model}` : ""} in ${Math.round((Date.now() - S.started) / 1000)} s. ⌘Z undoes it.`, "ok", "run");
      setStatusText(`${w.name} wrote ${words(result)} words.`);
    } catch (err) {
      showNote(/stopped/i.test(err.message) ? "Stopped." : err.message, /stopped/i.test(err.message) ? "" : "bad", "run");
    } finally {
      clearInterval(tick);
      S.busy = false;
      renderWriteButton();
      renderBar();
    }
  }

  /* ---------- templates and recent ---------- */

  const TEMPLATES = [
    ["Blank", ""],
    ["README", "# Project name\n\nOne sentence on what it is and who it's for.\n\n## Features\n\n- \n\n## Install\n\n```sh\nnpm install\n```\n\n## Use\n\n```sh\nnpm start\n```\n\n## Build\n\n```sh\nnpm run dist\n```\n\n## Notes\n\n"],
    ["Agent prompt", "# Task\n\nWhat you want done, in one or two sentences.\n\n## Context\n\n- Project: \n- Stack: \n- Where to look: \n\n## What to do\n\n1. \n2. \n3. \n\n## Constraints\n\n- Don't modify originals.\n- \n\n## Done when\n\n- [ ] \n- [ ] \n"],
    ["CLAUDE.md", "# CLAUDE.md\n\n## Project\n\nWhat this repository is, in two sentences.\n\n## Commands\n\n- Run: `npm start`\n- Build: `npm run dist`\n- Test: \n\n## Layout\n\n- `src/` \n\n## Conventions\n\n- \n\n## Don't\n\n- \n"],
    ["Meeting notes", `# Meeting notes · ${new Date().toISOString().slice(0, 10)}\n\n**Who:** \n\n## Agenda\n\n1. \n\n## Notes\n\n- \n\n## Decisions\n\n- \n\n## Actions\n\n- [ ] Who · what · when\n`],
    ["Changelog", `# Changelog\n\n## [Unreleased]\n\n### Added\n\n- \n\n### Changed\n\n- \n\n### Fixed\n\n- \n`]
  ];

  function renderTemplates() {
    ui.templates.replaceChildren(
      ...TEMPLATES.map(([label, body]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chip md-chip";
        b.textContent = label;
        b.addEventListener("click", () => newDoc(body));
        return b;
      })
    );
  }

  function renderRecent() {
    ui.recentField.hidden = !S.recent.length;
    ui.recent.replaceChildren(
      ...S.recent.map((p) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `md-recent-item${p === S.path ? " active" : ""}`;
        b.title = p;
        b.innerHTML = `<strong>${esc(baseName(p))}</strong><span>${esc(dirName(p).replace(/^\/Users\/[^/]+/, "~"))}</span>`;
        b.addEventListener("click", () => p !== S.path && openPath(p));
        return b;
      })
    );
  }

  /* ---------- painting ---------- */

  function renderBar() {
    ui.name.textContent = docName();
    ui.name.title = S.path || "Not saved yet";
    ui.state.textContent = S.busy ? "AI writing…" : dirty() ? (S.path ? "Edited" : "Not saved") : S.savedAt ? `Saved ${new Date(S.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
    ui.state.classList.toggle("dirty", dirty());
    for (const b of ui.view.querySelectorAll("[data-md]")) b.classList.toggle("confirm", S.confirm && b.dataset.md === S.confirm);
    for (const b of ui.view.querySelectorAll("[data-md='new'], [data-md='open']")) b.textContent = S.confirm === b.dataset.md ? "Discard?" : b.dataset.md === "new" ? "New" : "Open…";
    ui.text.readOnly = S.busy;
    const v = text();
    const lines = v ? v.split("\n").length : 0;
    ui.status.textContent = `${words(v).toLocaleString()} words · ${v.length.toLocaleString()} characters · ${lines.toLocaleString()} lines${S.path ? ` · ${S.path.replace(/^\/Users\/[^/]+/, "~")}` : ""}`;
    if (activeTool().id === "markdown") renderTicketFoot(activeTool());
  }

  function renderView() {
    ui.panes.dataset.view = S.view;
    for (const b of ui.view.querySelectorAll("[data-view]")) b.classList.toggle("active", b.dataset.view === S.view);
  }

  function refresh() {
    renderBar();
    renderPreview();
    renderWriteButton();
    renderRecent();
  }

  function onInput() {
    persist();
    renderBar();
    renderPreview();
    renderWriteButton();
  }

  /* ---------- wiring ---------- */

  ui.text.addEventListener("input", onInput);
  ui.text.addEventListener("scroll", syncScroll);
  ui.text.addEventListener("keydown", (event) => {
    if (S.busy) return;
    const cmd = event.metaKey || event.ctrlKey;
    if (cmd && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b") return event.preventDefault(), FORMAT.bold();
      if (key === "i") return event.preventDefault(), FORMAT.italic();
      if (key === "k") return event.preventDefault(), FORMAT.link();
    }
    if (event.key === "Enter" && !cmd && !event.shiftKey && !event.altKey && !event.isComposing) continueList(event);
    if (event.key === "Tab" && !cmd && !event.altKey) indent(event);
  });

  ui.view.addEventListener("click", (event) => {
    const fmt = event.target.closest("[data-fmt]")?.dataset.fmt;
    if (fmt && !S.busy) return FORMAT[fmt]?.();
    const view = event.target.closest("[data-view]")?.dataset.view;
    if (view) {
      S.view = view;
      keep("md.view", view);
      renderView();
      renderPreview();
      if (view !== "preview") ui.text.focus();
      return;
    }
    const act = event.target.closest("[data-md]")?.dataset.md;
    if (act) ACTIONS[act]?.();
  });

  const ACTIONS = {
    new: () => newDoc(""),
    open: openDoc,
    save: () => save(false),
    "save-as": () => save(true),
    copy: async () => {
      await api("copy", { text: text() });
      setStatusText(`Copied ${words(text())} words of Markdown.`);
    },
    "copy-html": async () => {
      await api("copy", { text: text(), html: toHtml(text()) });
      setStatusText("Copied as rich text. Paste into Mail, Notes, Docs or Slack.");
    },
    paste: async () => {
      if (S.busy) return;
      const clip = await api("paste");
      if (!clip) return setStatusText("The clipboard has no text.");
      const { selectionStart: a, selectionEnd: b } = ui.text;
      insert(a, b, clip);
    }
  };

  ui.mode.addEventListener("change", renderMode);
  ui.brief.addEventListener("input", renderWriteButton);
  ui.brief.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      if (!ui.write.disabled) runWriter();
    }
  });
  ui.service.addEventListener("change", () => {
    keep("md.service", ui.service.value);
    renderModels();
  });
  ui.model.addEventListener("change", () => keep(`md.model.${ui.service.value}`, ui.model.value));
  ui.write.addEventListener("click", runWriter);
  ui.stop.addEventListener("click", () => api("cancel", {}).catch(() => {}));

  new MutationObserver(() => renderPreview()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  renderTemplates();
  renderMode();
  renderView();

  let shown = false;
  window.MarkdownTool = {
    renderStage() {
      if (!shown) {
        shown = true;
        loadWriters();
        setTimeout(() => ui.text.focus(), 0);
      }
      refresh();
    },
    foot() {
      const v = text();
      return {
        label: S.path ? "Save" : "Save as .md…",
        disabled: S.busy || (!dirty() && Boolean(S.path)),
        left: `${docName()}${dirty() ? " · edited" : ""}`,
        right: `${words(v).toLocaleString()} words`,
        hint: "⌘S save · ⌘O open · ⌘N new · ⌘B ⌘I ⌘K format"
      };
    },
    run() {
      save(false);
    },
    open: openDoc,
    drop(paths) {
      const file = paths.find((p) => MD_FILE.test(p));
      if (file) openPath(file);
      else if (paths.length) setStatusText("Drop a .md, .markdown or .txt file to open it.");
    },
    command(cmd) {
      if (cmd === "new") newDoc("");
      if (cmd === "save") save(false);
      if (cmd === "save-as") save(true);
    }
  };

  if (activeTool().id === "markdown") render();
})();
