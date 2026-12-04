// A small adapter layer. Each adapter does two things: test a connection and stream text.
// Nothing here falls back to another provider. A failure is reported as a failure.
import { cleanModelText } from '../shared/prompt.js';
import { runCodex, codexStatus } from './codex.mjs';

export class ProviderError extends Error {
  constructor(message, code = 'provider-error') { super(message); this.code = code; }
}

const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[::1\]|.+\.localhost)$/i;

// Local or cloud comes from the address itself, so a label can never hide a remote host.
export function locationOf(p) {
  if (p.type === 'codex-cli') return 'cloud';
  try { return LOOPBACK.test(new URL(p.baseUrl).hostname) ? 'local' : 'cloud'; } catch { return 'cloud'; }
}

export function describeProvider(p, keyStored) {
  const location = locationOf(p);
  return {
    ...p, location, keyStored,
    needsKey: p.type === 'anthropic' || (p.type === 'openai-compatible' && location === 'cloud'),
    figmaCapable: p.type === 'codex-cli',
    figmaNote: p.type === 'codex-cli'
      ? 'Can operate Figma through its MCP connection.'
      : location === 'local'
        ? 'Writes prompts only. This host has no MCP client, so it cannot operate Figma.'
        : 'Writes prompts only. Figma accepts MCP connections only from listed clients, so this API path cannot operate Figma.',
  };
}

function networkMessage(p, err) {
  const code = err?.cause?.code || err?.code;
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'UND_ERR_CONNECT_TIMEOUT' || err?.message === 'fetch failed') {
    return locationOf(p) === 'local'
      ? `Nothing is answering at ${p.baseUrl}. Start the local server in LM Studio, then try again.`
      : `Could not reach ${p.baseUrl}. Check your connection and the address in Settings.`;
  }
  return `Could not reach ${p.baseUrl}: ${err?.message || 'unknown error'}.`;
}

function statusMessage(p, status, body = '') {
  if (status === 401 || status === 403) return `${p.name} rejected the API key. Check it in Settings.`;
  if (status === 404) return `${p.name} does not recognise the model "${p.model}". Check the model name in Settings.`;
  if (status === 429) return `${p.name} is rate limiting requests. Wait a moment and try again.`;
  const detail = String(body).slice(0, 200).replace(/\s+/g, ' ').trim();
  return `${p.name} returned status ${status}${detail ? `: ${detail}` : '.'}`;
}

const trimBase = url => String(url || '').replace(/\/+$/, '');

// ---- OpenAI-compatible: LM Studio, other local hosts, or a cloud endpoint ----
const openAI = {
  async test(p, { key }) {
    const headers = key ? { Authorization: `Bearer ${key}` } : {};
    let res;
    try { res = await fetch(`${trimBase(p.baseUrl)}/models`, { headers, signal: AbortSignal.timeout(6000) }); }
    catch (err) { return { ok: false, message: networkMessage(p, err) }; }
    if (!res.ok) return { ok: false, message: statusMessage(p, res.status, await res.text().catch(() => '')) };
    const ids = ((await res.json().catch(() => ({}))).data || []).map(m => m.id);
    if (!p.model) return { ok: false, message: 'Connected, but no model is selected.', models: ids };
    if (ids.length && !ids.includes(p.model)) return { ok: false, message: `Connected, but "${p.model}" is not available here.`, models: ids };
    return { ok: true, message: `Connected. ${p.model} is available.`, models: ids };
  },

  async stream(p, { system, user }, { key, signal, onText, onReasoning }) {
    if (!p.model) throw new ProviderError(`Choose a model for ${p.name} in Settings.`, 'no-model');
    let res;
    try {
      res = await fetch(`${trimBase(p.baseUrl)}/chat/completions`, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model: p.model, stream: true, max_tokens: p.maxTokens || 4000,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new ProviderError(networkMessage(p, err), 'unreachable');
    }
    if (!res.ok) throw new ProviderError(statusMessage(p, res.status, await res.text().catch(() => '')), 'http');

    let text = ''; let buffer = ''; let finish = null;
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        let json; try { json = JSON.parse(data); } catch { continue; }
        if (json.error) throw new ProviderError(`${p.name}: ${json.error.message || 'model error'}`, 'model');
        finish = json.choices?.[0]?.finish_reason || finish;
        const d = json.choices?.[0]?.delta || {};
        if (d.reasoning_content || d.reasoning) onReasoning?.();
        if (d.content) {
          text += d.content;
          const clean = cleanModelText(text);
          if (clean) onText?.(clean); else onReasoning?.();
        }
      }
    }
    const out = cleanModelText(text);
    if (finish === 'length') {
      throw new ProviderError(out
        ? `${p.name} stopped at its output limit (${p.maxTokens || 4000} tokens) before finishing. Raise the limit in Settings.`
        : `${p.name} spent its whole output limit (${p.maxTokens || 4000} tokens) reasoning and wrote nothing. Raise the limit in Settings.`, 'truncated');
    }
    return out;
  },
};

// ---- Anthropic ----
// ReproKit port: the Anthropic SDK is replaced by the plain Messages API over fetch (same request,
// same errors), so ReproKit needs no new dependency. Explicit settings only: no credentials or hosts
// are picked up from the environment.
const anthropicHeaders = key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' });
const anthropicBase = p => trimBase(p.baseUrl) || 'https://api.anthropic.com';

const anthropic = {
  async test(p, { key }) {
    if (!key) return { ok: false, message: `Add an API key for ${p.name}.` };
    let res;
    try { res = await fetch(`${anthropicBase(p)}/v1/models/${encodeURIComponent(p.model)}`, { headers: anthropicHeaders(key), signal: AbortSignal.timeout(10000) }); }
    catch (err) { return { ok: false, message: `Could not reach ${p.baseUrl}. Check your connection.` }; }
    if (!res.ok) return { ok: false, message: statusMessage(p, res.status, await res.text().catch(() => '')) };
    return { ok: true, message: `Connected. ${p.model} is available.` };
  },

  async stream(p, { system, user }, { key, signal, onText }) {
    if (!key) throw new ProviderError(`Add an API key for ${p.name} in Settings.`, 'no-key');
    let res;
    try {
      res = await fetch(`${anthropicBase(p)}/v1/messages`, {
        method: 'POST', signal, headers: anthropicHeaders(key),
        body: JSON.stringify({
          model: p.model, max_tokens: p.maxTokens || 8000, system, stream: true,
          output_config: { effort: 'medium' },
          messages: [{ role: 'user', content: user }],
        }),
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new ProviderError(`Could not reach ${p.baseUrl}. Check your connection.`, 'unreachable');
    }
    if (!res.ok) throw new ProviderError(statusMessage(p, res.status, await res.text().catch(() => '')), 'http');
    let text = ''; let buffer = ''; let stop = null;
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let event; try { event = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (event.type === 'error') throw new ProviderError(`${p.name}: ${event.error?.message || 'model error'}`, 'model');
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          text += event.delta.text; onText?.(cleanModelText(text));
        }
        if (event.type === 'message_delta' && event.delta?.stop_reason) stop = event.delta.stop_reason;
      }
    }
    if (stop === 'refusal') throw new ProviderError(`${p.name} declined this request. Nothing was changed.`, 'refusal');
    if (stop === 'max_tokens') throw new ProviderError(`${p.name} ran out of output space. Raise the output limit in Settings.`, 'truncated');
    return cleanModelText(text);
  },
};

// ---- Codex CLI: your signed-in Codex account ----
const codex = {
  async test() {
    const s = await codexStatus();
    if (!s.installed) return { ok: false, message: 'Codex is not installed on this Mac.' };
    if (!s.loggedIn) return { ok: false, message: 'Codex is installed but not signed in. Run "codex login".' };
    return { ok: true, message: `Connected. Codex ${s.version}, signed in.` };
  },
  async stream(p, { system, user }, { signal, onText }) {
    const outcome = await runCodex({ prompt: `${system}\n\n${user}`, model: p.model, signal, onEvent: e => {
      if (e.type === 'item.completed' && e.item?.type === 'agent_message') onText?.(cleanModelText(e.item.text));
    } });
    if (outcome.cancelled) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    if (outcome.code !== 0 || !outcome.lastMessage) throw new ProviderError(`Codex did not finish: ${outcome.errorText || `exit ${outcome.code}`}`, 'agent');
    return cleanModelText(outcome.lastMessage);
  },
};

const ADAPTERS = { 'openai-compatible': openAI, anthropic, 'codex-cli': codex };

export function adapterFor(p) {
  const a = ADAPTERS[p.type];
  if (!a) throw new ProviderError(`Unknown provider type "${p.type}".`, 'unknown');
  return a;
}
