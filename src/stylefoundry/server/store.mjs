// The local library: one JSON file, written atomically, with dated backups. No secrets ever go here.
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const SCHEMA = 1;
export const COLLECTIONS = ['prompts', 'fusions', 'figmaResults'];
const SECRET_KEY = /(api[-_]?key|secret|token|password)/i;

export const defaultProviders = () => [
  { id: 'local', type: 'openai-compatible', location: 'local', name: 'Qwen on LM Studio', baseUrl: 'http://127.0.0.1:1234/v1', model: 'qwen3.5-9b-mlx', maxTokens: 16000 },
  { id: 'anthropic', type: 'anthropic', location: 'cloud', name: 'Claude', baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5', maxTokens: 8000 },
  { id: 'openai', type: 'openai-compatible', location: 'cloud', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: '', maxTokens: 4000 },
  { id: 'codex', type: 'codex-cli', location: 'cloud', name: 'Codex', model: '' },
];

export const emptyLibrary = () => ({
  schema: SCHEMA,
  prompts: [], fusions: [], figmaResults: [],
  study: { position: 0, order: null, reviewed: [], known: [], revisit: [], lastDate: null, front: 'name' },
  draft: null,
  settings: { defaultProvider: 'local', figmaAgent: 'codex', figmaAgentModel: '', figmaDefaultTarget: 'new-file', figmaDraftFileUrl: '', figmaIdentity: null },
  providers: defaultProviders(),
});

// Keeps fields from the file and fills in anything a newer version added.
function upgrade(raw) {
  const base = emptyLibrary();
  const out = { ...base, ...raw, schema: SCHEMA, study: { ...base.study, ...raw.study }, settings: { ...base.settings, ...raw.settings } };
  const have = new Map((raw.providers || []).map(p => [p.id, p]));
  out.providers = [...base.providers.map(p => ({ ...p, ...have.get(p.id) })), ...(raw.providers || []).filter(p => !base.providers.some(b => b.id === p.id))];
  for (const c of COLLECTIONS) out[c] = Array.isArray(raw[c]) ? raw[c] : [];
  return out;
}

// Removes anything that looks like a credential before writing. Keys belong in the Keychain.
export function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !SECRET_KEY.test(k)).map(([k, v]) => [k, stripSecrets(v)]));
  }
  return value;
}

export async function openStore(dir) {
  const file = path.join(dir, 'library.json');
  await fs.mkdir(path.join(dir, 'backups'), { recursive: true });
  let lib;
  try {
    lib = upgrade(JSON.parse(await fs.readFile(file, 'utf8')));
  } catch (err) {
    if (err.code === 'ENOENT') lib = emptyLibrary();
    else {
      // A damaged file is kept beside the new one, never overwritten.
      const kept = path.join(dir, `library.damaged-${Date.now()}.json`);
      await fs.rename(file, kept);
      lib = emptyLibrary();
      lib.recoveredFrom = path.basename(kept);
    }
  }

  let queue = Promise.resolve();
  async function persist() {
    const stamp = new Date().toISOString().slice(0, 10);
    const backup = path.join(dir, 'backups', `library-${stamp}.json`);
    try { await fs.access(backup); } catch { await fs.copyFile(file, backup).catch(() => {}); await prune(dir); }
    const tmp = `${file}.${process.pid}.tmp`;
    const h = await fs.open(tmp, 'w');
    await h.writeFile(JSON.stringify(stripSecrets(lib), null, 1));
    await h.sync();
    await h.close();
    await fs.rename(tmp, file);
  }
  const write = fn => {
    const run = queue.then(async () => { const out = await fn(lib); await persist(); return out; });
    queue = run.catch(() => {});
    return run;
  };
  const now = () => new Date().toISOString();

  return {
    dir, file,
    read: () => lib,
    write,
    create: (coll, rec) => write(l => {
      const item = { ...stripSecrets(rec), id: randomUUID(), createdAt: now(), updatedAt: now() };
      l[coll].unshift(item);
      return item;
    }),
    update: (coll, id, patch) => write(l => {
      const i = l[coll].findIndex(x => x.id === id);
      if (i < 0) throw Object.assign(new Error('That item no longer exists.'), { status: 404 });
      l[coll][i] = { ...l[coll][i], ...stripSecrets(patch), id, createdAt: l[coll][i].createdAt, updatedAt: now() };
      return l[coll][i];
    }),
    remove: (coll, id) => write(l => { l[coll] = l[coll].filter(x => x.id !== id); return { ok: true }; }),
    setSection: (section, value) => write(l => { l[section] = stripSecrets(value); return l[section]; }),
    patchSection: (section, value) => write(l => { l[section] = { ...l[section], ...stripSecrets(value) }; return l[section]; }),
    exportable: () => ({ exportedAt: now(), app: 'Style Foundry', prompts: lib.prompts, fusions: lib.fusions, figmaResults: lib.figmaResults, study: lib.study }),
    flush: () => queue,
  };
}

async function prune(dir, keep = 14) {
  const b = path.join(dir, 'backups');
  const names = (await fs.readdir(b)).filter(n => n.startsWith('library-')).sort();
  for (const n of names.slice(0, Math.max(0, names.length - keep))) await fs.unlink(path.join(b, n)).catch(() => {});
}
