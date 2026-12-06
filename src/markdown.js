/* Markdown writer (Dev): open, save, copy and paste .md files, and have ChatGPT or Venice write
   Markdown. The renderer reaches all of this through window.reprokit.markdown(channel, payload).

   Files: Open only reads. Save writes the document you are editing: the file you opened (your own
   edit, as in any editor) or, for a new document, a file you name. Save as always asks for a name. */

const fs = require("node:fs/promises");
const path = require("node:path");

const MD_EXTENSIONS = ["md", "markdown", "mdown", "mkd", "mdx", "txt"];
const MD_PATTERN = new RegExp(`\\.(${MD_EXTENSIONS.join("|")})$`, "i");
const MAX_BYTES = 8 * 1024 * 1024;

const SYSTEMS = {
  document: `You write clean, well-structured Markdown documents. The user describes what they need; you write the whole document.
Rules:
- Output GitHub-flavoured Markdown only: headings, short paragraphs, lists, tables, fenced code blocks with a language, task lists where they help.
- Start with a single # title unless the user asks otherwise.
- Be concrete and complete; no filler, no placeholders like "Lorem ipsum" or "TBD" unless asked.
- Never wrap the whole answer in a code fence and never add commentary before or after the document.`,
  prompt: `You write prompts and instruction files for AI coding and writing agents (Claude Code, Codex, ChatGPT, Cursor), in Markdown. The user describes the task, project or agent they need; you write the prompt they will paste or save (for example a task brief, a system prompt, a CLAUDE.md or AGENTS.md).
Rules:
- Address the agent directly, in the second person, in plain imperative sentences.
- Structure it with Markdown headings, for example: Goal, Context, What to do, Constraints, Done when. Use only the sections that help; keep each one tight.
- Keep every fact, name, path and requirement the user gives; do not invent project details. Where something essential is missing, add a short "Open questions" list rather than guessing.
- Never wrap the whole answer in a code fence and never add commentary before or after the prompt.`,
  improve: `You edit Markdown documents. You receive a document and an instruction; you return the whole revised document.
Rules:
- Follow the instruction. If there is none, tidy it: fix spelling, grammar and Markdown syntax, make heading levels consistent, tighten wording, keep the author's voice.
- Keep all facts, links, code and meaning unless the instruction says to change them.
- Return the complete document in Markdown only. Never wrap it in a code fence and never add commentary before or after it.`
};

const REPLY = "Reply with the Markdown text only.";

function clean(text) {
  let out = String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  // Models sometimes fence the whole answer anyway.
  const fenced = out.match(/^```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```$/i);
  if (fenced) out = fenced[1].trim();
  return out;
}

async function readMarkdown(filePath) {
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error("That is not a file.");
  if (stat.size > MAX_BYTES) throw new Error("That file is over 8 MB, too big for the Markdown writer.");
  const text = await fs.readFile(filePath, "utf8");
  return { path: filePath, name: path.basename(filePath), text, modified: stat.mtimeMs };
}

function register(ipcMain, { dialog, clipboard, BrowserWindow, writers, write }) {
  const win = () => BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  const running = new Map();

  const handle = (channel, fn) =>
    ipcMain.handle(`md-${channel}`, async (_event, payload = {}) => {
      try {
        return { ok: true, data: await fn(payload || {}) };
      } catch (err) {
        return { ok: false, error: err.message || String(err), code: err.code || "FAILED" };
      }
    });

  handle("open", async ({ defaultPath } = {}) => {
    const res = await dialog.showOpenDialog(win(), {
      title: "Open Markdown",
      defaultPath,
      properties: ["openFile"],
      filters: [{ name: "Markdown", extensions: MD_EXTENSIONS }, { name: "All files", extensions: ["*"] }]
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return readMarkdown(res.filePaths[0]);
  });

  handle("read", async ({ path: filePath }) => {
    if (!filePath) throw new Error("No file given.");
    return readMarkdown(filePath);
  });

  handle("save", async ({ path: filePath, text = "", saveAs = false, suggestedName = "Untitled.md", defaultDir }) => {
    let target = saveAs || !filePath ? "" : filePath;
    if (!target) {
      const base = filePath ? path.basename(filePath) : suggestedName;
      const dir = filePath ? path.dirname(filePath) : defaultDir;
      const res = await dialog.showSaveDialog(win(), {
        title: saveAs ? "Save Markdown as" : "Save Markdown",
        defaultPath: dir ? path.join(dir, base) : base,
        filters: [{ name: "Markdown", extensions: ["md", "markdown"] }, { name: "Plain text", extensions: ["txt"] }],
        properties: ["createDirectory", "showOverwriteConfirmation"]
      });
      if (res.canceled || !res.filePath) return null;
      target = MD_PATTERN.test(res.filePath) ? res.filePath : `${res.filePath}.md`;
    }
    const body = String(text);
    await fs.writeFile(target, body.endsWith("\n") || !body ? body : `${body}\n`, "utf8");
    const stat = await fs.stat(target);
    return { path: target, name: path.basename(target), modified: stat.mtimeMs };
  });

  handle("copy", async ({ text = "", html }) => {
    if (html) clipboard.write({ text: String(text), html: String(html) });
    else clipboard.writeText(String(text));
    return true;
  });

  handle("paste", async () => clipboard.readText());

  handle("writers", async () => writers());

  handle("write", async ({ id = "write", mode = "document", brief = "", document = "", service, model }) => {
    const system = SYSTEMS[mode] || SYSTEMS.document;
    const ask = String(brief || "").trim().slice(0, 12000);
    const doc = String(document || "").slice(0, 60000);
    if (mode === "improve" && !doc.trim()) throw new Error("There is no document to improve yet. Write or open one first.");
    if (mode !== "improve" && !ask) throw new Error("Describe what to write first.");
    const user =
      mode === "improve"
        ? `Instruction: ${ask || "Tidy and improve this document."}\n\nThe document:\n\n${doc}`
        : `${ask}${doc.trim() ? `\n\nFor context, the document open in the editor so far (do not repeat it unless asked):\n\n${doc.slice(0, 20000)}` : ""}`;
    running.get(id)?.abort();
    const abort = new AbortController();
    running.set(id, abort);
    try {
      const out = await write({ service, model, system, user, reply: REPLY, signal: abort.signal, label: `Markdown writer (${mode})` });
      const text = clean(out.text);
      if (!text) throw new Error("The service answered with nothing. Try again.");
      return { text, model: out.model };
    } finally {
      if (running.get(id) === abort) running.delete(id);
    }
  });

  handle("cancel", async ({ id = "write" }) => {
    running.get(id)?.abort();
    return true;
  });
}

module.exports = { register, MD_PATTERN, clean };
