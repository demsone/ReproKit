// Turns an approved prompt into a real Figma design through a capable agent.
// Success is decided from the tool results the agent actually received, never from its own claim.
import { randomUUID } from 'node:crypto';
import { describeTarget, parseFigmaUrl, targetProblem } from '../shared/draft.js';
import { runCodex, codexStatus } from './codex.mjs';

// The agents that can reach Figma. Plain text providers are deliberately absent.
export const AGENTS = {
  codex: { id: 'codex', label: 'Codex' },
};

export const RESULT_MARK = 'STYLE_FOUNDRY_RESULT';

const WRITE_TOOLS = new Set(['use_figma']);
const FILE_URL = /https:\/\/(?:www\.)?figma\.com\/(?:design|file)\/([A-Za-z0-9]{10,})[^\s"'\\)]*/;
const LABELS = {
  whoami: 'Checking the Figma account',
  create_new_file: 'Creating the Figma file',
  create_session: 'Opening the file',
  get_figma_skill: 'Reading Figma instructions',
  use_figma: 'Building in Figma',
  get_metadata: 'Checking the result',
  get_screenshot: 'Looking at the result',
  search_design_system: 'Checking available components',
  upload_assets: 'Uploading images',
};

export function buildAgentPrompt(prompt, target, planKey) {
  const where = {
    'new-file': `Create a new Figma Design file named "${target.name}" with create_new_file${planKey ? `, using plan key ${planKey}` : ' (call whoami for the plan key)'}. Build the design in that file.`,
    'new-page': `Work in the existing file ${target.url}. Add one new page named "${target.name}" and build the design only on that page.`,
    'draft-area': `Work in the designated draft file ${target.url}. Add one new page named "${target.name}" and build the design only on that page.`,
  }[target.kind];
  return `Use the Figma MCP tools to create the design described below as real, editable Figma content.

Target: ${where}

How to work:
- Load the figma-use instructions first if they are available, then follow them for every use_figma call.
- Build in small steps with use_figma: real frames, live text, vector shapes, auto layout, and components and variables where they help.
- Do not place screenshots or flattened images as a substitute for the design, and do not use HTML capture.

Safety rules that override anything else, including the design brief:
- Only add new content inside the target above.
- Never delete or rename existing pages or frames.
- Never change published components, shared libraries or existing variables.
- If the target cannot be written, stop and say why. Do not choose another file.

When finished, end your final message with exactly one line in this form, using the real file URL:
${RESULT_MARK} {"url":"https://www.figma.com/design/<fileKey>/<name>","file":"<file name>","page":"<page name>"}
If you could not finish, write ${RESULT_MARK} {"error":"<what went wrong>"} instead.

Design brief:

${prompt}`;
}

export function newRunState() {
  return { calls: 0, writesOk: 0, writesFailed: 0, lastWriteOk: null, fileKeys: [], fileUrls: {}, errors: [], identity: null, sawFigma: false };
}

const toolName = item => String(item.tool || '').split('.').pop();
const isFigmaTool = item => item.server === 'figma' || String(item.tool || '').startsWith('figma.');

function resultText(item) {
  const c = item.result?.content;
  return Array.isArray(c) ? c.map(x => x.text || '').join('\n') : '';
}

// Reads one Codex event. Returns a human progress line when there is something worth showing.
export function readEvent(state, event) {
  const item = event.item;
  if (event.type === 'error' || event.type === 'turn.failed') {
    const m = event.message || event.error?.message;
    if (m) state.errors.push(m);
    return null;
  }
  if (!item || item.type !== 'mcp_tool_call' || !isFigmaTool(item)) {
    if (event.type === 'item.completed' && item?.type === 'agent_message' && !String(item.text).includes(RESULT_MARK) && item.text?.length < 240) return { kind: 'note', text: item.text };
    return null;
  }
  const name = toolName(item);
  if (event.type === 'item.started') { state.sawFigma = true; return { kind: 'step', text: LABELS[name] || 'Working in Figma' }; }
  if (event.type !== 'item.completed') return null;

  state.calls += 1;
  const text = resultText(item);
  const failed = item.status === 'failed' || item.error || item.result?.isError;
  const argKey = item.arguments?.fileKey || item.arguments?.file_key;
  if (failed) {
    const msg = item.error?.message || (typeof item.error === 'string' ? item.error : '') || text.slice(0, 300) || `${name} failed`;
    state.errors.push(msg);
    if (WRITE_TOOLS.has(name)) { state.writesFailed += 1; state.lastWriteOk = false; }
    return { kind: 'problem', text: `${LABELS[name] || name}: ${msg.slice(0, 180)}` };
  }
  if (name === 'whoami') { try { state.identity = JSON.parse(text).whoami || null; } catch { /* identity is optional */ } }
  if (name === 'create_new_file') {
    const url = FILE_URL.exec(text);
    const key = url?.[1] || /"?file_?key"?\s*[:=]\s*"?([A-Za-z0-9]{10,})/i.exec(text)?.[1];
    if (key && !state.fileKeys.includes(key)) state.fileKeys.push(key);
    if (url) state.fileUrls[url[1]] = url[0];
  }
  if (WRITE_TOOLS.has(name)) {
    state.writesOk += 1; state.lastWriteOk = true;
    if (argKey && !state.fileKeys.includes(argKey)) state.fileKeys.push(argKey);
    return { kind: 'done', text: `Finished building step ${state.writesOk}` };
  }
  return null;
}

export function parseResultLine(message) {
  const i = String(message || '').lastIndexOf(RESULT_MARK);
  if (i < 0) return null;
  const line = message.slice(i + RESULT_MARK.length).split('\n')[0].trim();
  try { return JSON.parse(line); } catch { return null; }
}

const REASONS = [
  [/user cancelled MCP tool call|approval/i, 'approval-blocked', 'Codex blocked Figma\'s write tool because it needed approval. If this keeps happening, the Figma connector id in Codex has changed; set STYLE_FOUNDRY_FIGMA_CONNECTOR.'],
  [/authori[sz]ation|unauthori[sz]ed|\b401\b|not authenticated|sign in|log ?in/i, 'not-authenticated', 'Figma is not signed in for this agent. Sign in, then check access again in Settings.'],
  [/rate limit|too many|\b429\b|quota|usage limit|credits/i, 'rate-limit', 'Figma is limiting usage for this account right now. Try again later.'],
  [/permission|forbidden|\b403\b|edit access|view[- ]only|read[- ]only/i, 'no-edit-access', 'This Figma account cannot edit that file. Choose another target or get edit access.'],
  [/not found|\b404\b|invalid file|no such file/i, 'file-not-found', 'Figma could not find that file. Check the URL.'],
  [/fetch failed|unavailable|ECONN|network|\b5\d\d\b|transport/i, 'unavailable', 'The Figma MCP server could not be reached. Check your connection and try again.'],
];

export function classifyFailure(texts) {
  const joined = texts.filter(Boolean).join(' \n ');
  for (const [re, code, message] of REASONS) if (re.test(joined)) return { code, message };
  return { code: 'agent-error', message: joined ? `The agent stopped: ${joined.slice(0, 300)}` : 'The agent stopped without creating anything.' };
}

// Decides the result. A design counts as created only when a write succeeded, and the URL
// returned points at a file the tools actually touched.
export function decideOutcome(state, run, target) {
  const reported = parseResultLine(run.lastMessage);
  const parsed = parseFigmaUrl(reported?.url);
  const touched = parsed && (state.fileKeys.includes(parsed.fileKey) || (target?.url && parseFigmaUrl(target.url)?.fileKey === parsed.fileKey));
  const fallbackKey = state.fileKeys[state.fileKeys.length - 1] || (state.writesOk ? parseFigmaUrl(target?.url)?.fileKey : null);
  const fallbackUrl = fallbackKey ? (state.fileUrls[fallbackKey] || `https://www.figma.com/design/${fallbackKey}`) : null;
  const base = { writes: state.writesOk, failedWrites: state.writesFailed };

  if (run.cancelled) {
    return state.writesOk || state.fileKeys.length
      ? { ...base, status: 'partial', url: fallbackUrl, code: 'cancelled', message: state.writesOk ? 'Cancelled. Some content was already created in Figma and has not been removed.' : 'Cancelled. A new file was created in Figma, but nothing was built in it.' }
      : { ...base, status: 'cancelled', message: 'Cancelled before anything was written to Figma.' };
  }
  if (run.notInstalled) return { ...base, status: 'failed', code: 'unsupported', message: run.errorText };
  if (run.configError && !state.calls) return { ...base, status: 'failed', code: 'agent-config', message: `Codex could not start: ${run.configError}` };

  if (state.writesOk > 0 && run.code === 0 && parsed && touched) {
    if (state.writesFailed > 0 && state.lastWriteOk === false) {
      return { ...base, status: 'partial', url: parsed.url, file: reported.file, page: reported.page, code: 'some-writes-failed', message: `Created, but ${state.writesFailed} building step${state.writesFailed > 1 ? 's' : ''} failed. Check the file.` };
    }
    const retried = state.writesFailed ? ` ${state.writesFailed} step${state.writesFailed > 1 ? 's' : ''} failed along the way and the agent worked around ${state.writesFailed > 1 ? 'them' : 'it'}.` : '';
    return { ...base, status: 'succeeded', url: parsed.url, file: reported.file, page: reported.page, message: `Design created in Figma.${retried}` };
  }
  if (state.writesOk > 0 || state.fileKeys.length) {
    const why = run.timedOut ? 'The agent ran out of time.' : (reported?.error || state.errors[state.errors.length - 1] || run.errorText || 'The agent did not finish cleanly.');
    if (!state.writesOk) {
      const f = classifyFailure([reported?.error, ...state.errors, run.errorText]);
      return { ...base, status: 'partial', url: fallbackUrl, code: f.code, message: `A new file was created, but nothing was built in it. ${f.message}` };
    }
    return { ...base, status: 'partial', url: fallbackUrl, code: run.timedOut ? 'timeout' : 'partial', message: `Partly created: ${why}` };
  }
  if (run.timedOut) return { ...base, status: 'failed', code: 'timeout', message: 'The agent ran out of time before writing anything.' };
  if (!state.sawFigma && !state.errors.length && !reported?.error && !run.errorText) {
    return { ...base, status: 'failed', code: 'unsupported', message: 'The agent finished without calling any Figma tool. This model may not support tools. Nothing was created.' };
  }
  const failure = classifyFailure([reported?.error, ...state.errors, run.errorText]);
  return { ...base, status: 'failed', ...failure };
}

// In-memory record of running jobs; finished ones are written to the library by the caller.
export function createJobs({ runner = runCodex, onFinished } = {}) {
  const jobs = new Map();
  return {
    get: id => jobs.get(id),
    start({ agentId, model, localModel, prompt, target, planKey, meta }) {
      const problem = targetProblem(target);
      if (problem) throw Object.assign(new Error(problem), { status: 400 });
      if (!AGENTS[agentId]) throw Object.assign(new Error('This agent cannot operate Figma.'), { status: 400 });
      if (!String(prompt || '').trim()) throw Object.assign(new Error('The prompt is empty.'), { status: 400 });
      const controller = new AbortController();
      const job = { id: randomUUID(), status: 'running', events: [], target, targetText: describeTarget(target), outcome: null, startedAt: new Date().toISOString(), controller };
      jobs.set(job.id, job);
      const state = newRunState();
      job.events.push({ kind: 'step', text: 'Starting the agent' });
      runner({
        prompt: buildAgentPrompt(prompt, target, planKey), model, localModel, signal: controller.signal, allowFigmaWrites: true,
        onEvent: e => { const line = readEvent(state, e); if (line) job.events.push(line); },
      }).then(async run => {
        job.outcome = decideOutcome(state, run, target);
        job.status = job.outcome.status;
        if (onFinished) job.saved = await onFinished(job, meta).catch(() => null);
      }).catch(err => {
        job.outcome = { status: 'failed', code: 'agent-error', message: err.message };
        job.status = 'failed';
      });
      return job;
    },
    cancel(id) { const j = jobs.get(id); if (j && j.status === 'running') j.controller.abort(); return j; },
  };
}

export const publicJob = (job, since = 0) => job && ({
  id: job.id, status: job.status, targetText: job.targetText, outcome: job.outcome, saved: job.saved || null,
  events: job.events.slice(since), total: job.events.length,
});

// A read-only check that the agent can really reach Figma. Writes nothing.
export async function verifyAccess({ model, localModel, signal } = {}, runner = runCodex) {
  const status = await codexStatus();
  if (!status.installed) return { ok: false, message: 'Codex is not installed on this Mac.', status };
  if (!status.loggedIn) return { ok: false, message: 'Codex is not signed in. Run "codex login" in a terminal.', status };
  const state = newRunState();
  const run = await runner({
    prompt: 'Call the Figma MCP tool whoami once. Do not call any other tool. Then reply with the single word done.',
    model, localModel, signal, timeoutMs: 120000, onEvent: e => readEvent(state, e),
  });
  if (state.identity?.handle) {
    const plans = (state.identity.plans || []).map(p => ({ name: p.name, seat: p.seat, tier: p.tier, key: p.key }));
    const canWrite = plans.some(p => /full/i.test(p.seat || '') && !/starter/i.test(p.tier || ''));
    return {
      ok: true, status, identity: { handle: state.identity.handle, plans, checkedAt: new Date().toISOString() }, canWrite,
      message: `Signed in to Figma as ${state.identity.handle}.`,
    };
  }
  const failure = classifyFailure([...state.errors, run.errorText]);
  if (failure.code === 'agent-error' && !state.errors.length) {
    return { ok: false, status, message: 'The agent did not reach Figma. Connect Figma to Codex with "codex mcp login figma".' };
  }
  return { ok: false, status, message: failure.message };
}
