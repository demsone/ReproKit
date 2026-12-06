// Style Foundry's Glossary and Builder inside ReproKit: the main-process side.
// This replaces Style Foundry's loopback HTTP server with IPC. The store, provider adapters,
// Codex runner and Figma job logic are Style Foundry's own modules (see ./server), unchanged
// except that the Anthropic adapter talks to the API with fetch instead of the SDK.
import fs from 'node:fs/promises';
import path from 'node:path';
import { openStore, COLLECTIONS } from './server/store.mjs';
import { adapterFor, describeProvider, locationOf } from './server/providers.mjs';
import * as keychain from './server/keychain.mjs';
import { createJobs, publicJob, verifyAccess, AGENTS } from './server/figma.mjs';
import { codexStatus } from './server/codex.mjs';
import { directionMessages, parseDirections } from './shared/directions.js';
import { modelMessages } from './shared/prompt.js';
import { fusionTitle, resolveFusion } from './shared/fusion.js';

const fail = message => Object.assign(new Error(message), { expose: true });

export async function register(ipcMain, { app, dialog, shell }) {
  // The library lives with ReproKit's own data, not inside the app bundle.
  const store = await openStore(path.join(app.getPath('userData'), 'style-foundry'));
  const running = new Map();

  const jobs = createJobs({
    onFinished: async (job, meta) => {
      const o = job.outcome;
      if (!o.url || !['succeeded', 'partial'].includes(o.status)) return null;
      const result = await store.create('figmaResults', {
        url: o.url, name: o.file || job.target.name, page: o.page || '', status: o.status, agent: meta.agentLabel,
        promptId: meta.promptId, promptName: meta.promptName, prompt: meta.prompt, fusion: meta.fusion, notes: o.status === 'partial' ? o.message : '',
      });
      if (meta.promptId) await store.update('prompts', meta.promptId, { figmaResultId: result.id, figmaUrl: o.url }).catch(() => {});
      return result;
    },
  });

  const provider = id => {
    const p = store.read().providers.find(x => x.id === id);
    if (!p) throw fail('That provider is not configured.');
    return p;
  };
  const providersPublic = () => Promise.all(store.read().providers.map(async p => describeProvider(p, await keychain.hasKey(p.id))));

  const library = async () => {
    const l = store.read();
    return { prompts: l.prompts, fusions: l.fusions, figmaResults: l.figmaResults, draft: l.draft, settings: l.settings, providers: await providersPublic(), dataDir: store.dir, recoveredFrom: l.recoveredFrom || null };
  };

  // Every handler answers { ok, value } or { ok: false, error } so the renderer sees plain messages.
  const handle = (name, fn) => ipcMain.handle(`sf-${name}`, async (event, payload = {}) => {
    try { return { ok: true, value: await fn(payload, event) }; }
    catch (err) { return { ok: false, error: err.message || 'Something went wrong.' }; }
  });

  handle('library', library);
  handle('create', ({ coll, record }) => { if (!COLLECTIONS.includes(coll)) throw fail('Unknown collection.'); return store.create(coll, record); });
  handle('update', ({ coll, id, patch }) => { if (!COLLECTIONS.includes(coll)) throw fail('Unknown collection.'); return store.update(coll, id, patch); });
  handle('remove', ({ coll, id }) => { if (!COLLECTIONS.includes(coll)) throw fail('Unknown collection.'); return store.remove(coll, id); });
  handle('draft', ({ draft }) => store.setSection('draft', draft));
  handle('settings', ({ patch }) => store.patchSection('settings', patch));
  handle('reveal-data', () => shell.openPath(store.dir));

  handle('provider-update', async ({ id, patch }) => {
    provider(id);
    const clean = Object.fromEntries(['name', 'baseUrl', 'model', 'maxTokens'].filter(k => k in patch).map(k => [k, patch[k]]));
    await store.write(l => { const i = l.providers.findIndex(x => x.id === id); l.providers[i] = { ...l.providers[i], ...clean }; });
    return describeProvider(provider(id), await keychain.hasKey(id));
  });
  handle('provider-key', async ({ id, key }) => {
    provider(id);
    if (key) await keychain.setKey(id, key); else await keychain.deleteKey(id);
    return { keyStored: Boolean(key) };
  });
  handle('provider-test', async ({ id }) => {
    const p = provider(id);
    return adapterFor(p).test(p, { key: await keychain.getKey(p.id) });
  });

  // Streams a prompt (or three directions) from a model. Progress goes out as sf-event messages.
  handle('generate', async ({ requestId, providerId, kind, input, confirmCloud }, event) => {
    const p = provider(providerId);
    // A cloud request must say so. The interface only sets this from a button naming the provider.
    if (locationOf(p) === 'cloud' && !confirmCloud) throw fail(`${p.name} is a cloud model. Choose it explicitly to send your brief there.`);
    const adapter = adapterFor(p);
    const messages = kind === 'directions' ? directionMessages(input || {}) : modelMessages(input || {});
    const key = await keychain.getKey(p.id);
    const controller = new AbortController();
    running.set(requestId, controller);
    const send = obj => { if (!event.sender.isDestroyed()) event.sender.send('sf-event', { requestId, ...obj }); };
    const model = { providerId: p.id, name: p.name, model: p.model || 'default', location: locationOf(p) };
    let last = 0; let lastReason = 0;
    try {
      const text = await adapter.stream(p, messages, {
        key, signal: controller.signal,
        onReasoning: () => { if (Date.now() - lastReason > 1000) { lastReason = Date.now(); send({ type: 'status', text: 'reasoning' }); } },
        onText: t => { if (kind !== 'directions' && Date.now() - last > 120) { last = Date.now(); send({ type: 'text', text: t }); } },
      });
      if (!text) throw fail(`${p.name} returned no text.`);
      return kind === 'directions' ? { directions: parseDirections(text), model } : { text, model };
    } catch (err) {
      if (err.name === 'AbortError') return { aborted: true };
      throw err;
    } finally {
      running.delete(requestId);
    }
  });
  handle('generate-cancel', ({ requestId }) => { running.get(requestId)?.abort(); return true; });

  // Figma, through Codex.
  handle('figma-status', async () => {
    const agent = await codexStatus();
    return { agents: Object.values(AGENTS).map(x => ({ ...x, ...agent })), identity: store.read().settings.figmaIdentity };
  });
  handle('figma-verify', async () => {
    const result = await verifyAccess({ model: store.read().settings.figmaAgentModel });
    await store.patchSection('settings', { figmaIdentity: result.ok ? result.identity : null });
    return result;
  });
  handle('figma-start', async body => {
    const { settings, prompts } = store.read();
    if (!body.approved) throw fail('The prompt must be reviewed and approved first.');
    const saved = prompts.find(x => x.id === body.promptId);
    const fusion = saved?.styles?.length ? fusionTitle(resolveFusion(saved.styles, saved.overrides).members) : '';
    const job = jobs.start({
      agentId: body.agentId, model: settings.figmaAgentModel, prompt: body.prompt, target: body.target,
      planKey: settings.figmaIdentity?.plans?.[0]?.key,
      meta: { promptId: saved?.id || null, promptName: saved?.name || body.target?.name, prompt: body.prompt, fusion, agentLabel: `${AGENTS[body.agentId]?.label || body.agentId}${settings.figmaAgentModel ? ` (${settings.figmaAgentModel})` : ''}` },
    });
    return publicJob(job);
  });
  handle('figma-poll', ({ id, since }) => {
    const job = jobs.get(id);
    if (!job) throw fail('That run is no longer available.');
    return publicJob(job, Number(since) || 0);
  });
  handle('figma-cancel', ({ id }) => publicJob(jobs.cancel(id)));

  // Brings prompts, fusions, Figma results and model settings over from Style Foundry's library.json.
  // The file is only read. API keys are never in that file; they stay in the Keychain.
  handle('import', async () => {
    const pick = await dialog.showOpenDialog({ title: 'Choose Style Foundry’s library.json (in its data folder)', properties: ['openFile'], filters: [{ name: 'Style Foundry library', extensions: ['json'] }] });
    if (pick.canceled || !pick.filePaths[0]) return null;
    let raw;
    try { raw = JSON.parse(await fs.readFile(pick.filePaths[0], 'utf8')); } catch { throw fail('That file is not a readable Style Foundry library.'); }
    if (!Array.isArray(raw.prompts) && !Array.isArray(raw.fusions)) throw fail('That file is not a Style Foundry library.');
    const added = { prompts: 0, fusions: 0, figmaResults: 0 };
    await store.write(l => {
      for (const c of COLLECTIONS) {
        const have = new Set(l[c].map(x => x.id));
        for (const item of raw[c] || []) if (item?.id && !have.has(item.id)) { l[c].push(item); added[c] += 1; }
      }
      if (Array.isArray(raw.providers)) {
        l.providers = l.providers.map(p => {
          const o = raw.providers.find(x => x.id === p.id);
          return o ? { ...p, ...Object.fromEntries(['name', 'baseUrl', 'model', 'maxTokens'].filter(k => k in o).map(k => [k, o[k]])) } : p;
        });
      }
      if (raw.settings) l.settings = { ...l.settings, ...raw.settings };
    });
    return added;
  });

  handle('open-url', ({ url }) => {
    const u = new URL(String(url));
    if (u.protocol !== 'https:') throw fail('Only https links open from here.');
    return shell.openExternal(u.href);
  });
}
