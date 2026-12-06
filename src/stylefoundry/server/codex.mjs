// Runs the Codex CLI. Codex is a client Figma's remote MCP server accepts, and it holds its own
// Figma sign-in, so this app never sees a Figma credential.
import { execFile, spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let resolved;

// Codex's Figma connector. Figma write tools need approval, and `codex exec` cannot ask, so a
// Figma run pre-approves Figma's tools only. The sandbox stays read-only for everything else.
const FIGMA_CONNECTOR = process.env.STYLE_FOUNDRY_FIGMA_CONNECTOR || 'connector_68df038e0ba48191908c8434991bbac2';

function exec(cmd, args, timeout = 15000) {
  return new Promise(resolve => {
    execFile(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' }));
  });
}

// Apps launched from Finder have a minimal PATH, so look where Node version managers put things.
export async function findCodex() {
  if (process.env.STYLE_FOUNDRY_CODEX) return process.env.STYLE_FOUNDRY_CODEX;
  if (resolved && existsSync(resolved)) return resolved;
  const shell = await exec('/bin/zsh', ['-lc', 'command -v codex'], 8000);
  const fromShell = shell.stdout.trim().split('\n').pop();
  if (fromShell && existsSync(fromShell)) return (resolved = fromShell);
  const nvm = path.join(os.homedir(), '.nvm/versions/node');
  const candidates = ['/opt/homebrew/bin/codex', '/usr/local/bin/codex'];
  if (existsSync(nvm)) for (const v of readdirSync(nvm).sort().reverse()) candidates.push(path.join(nvm, v, 'bin/codex'));
  return (resolved = candidates.find(existsSync) || null);
}

function childEnv(bin) {
  // Codex scripts need their own node on PATH when started from a Finder launch.
  return { ...process.env, PATH: `${path.dirname(bin)}:${process.env.PATH || ''}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin` };
}

export async function codexStatus() {
  const bin = await findCodex();
  if (!bin) return { installed: false, loggedIn: false, figmaConfigured: false };
  const run = args => new Promise(res => execFile(bin, args, { timeout: 15000, env: childEnv(bin), maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => res({ ok: !err, out: `${stdout || ''}${stderr || ''}` })));
  const [version, login, mcp] = await Promise.all([run(['--version']), run(['login', 'status']), run(['mcp', 'list', '--json'])]);
  let figmaConfigured = false;
  try { figmaConfigured = JSON.parse(mcp.out).some(s => s.name === 'figma' && s.enabled !== false); }
  catch { figmaConfigured = /\bfigma\b/.test(mcp.out); }
  return {
    installed: true,
    version: (version.out.match(/[\d.]+/) || [''])[0],
    loggedIn: login.ok && /logged in/i.test(login.out),
    figmaConfigured,
  };
}

// Spawns `codex exec` with a read-only sandbox, so the agent can reach its MCP tools but cannot
// touch files on this Mac. Each JSON event goes to onEvent.
export async function runCodex({ prompt, model, localModel, signal, timeoutMs = 15 * 60 * 1000, onEvent, allowFigmaWrites = false }) {
  const bin = await findCodex();
  if (!bin) return { code: -1, errorText: 'Codex is not installed on this Mac.', notInstalled: true };
  const args = ['exec', '--json', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-c', 'approval_policy="never"'];
  if (allowFigmaWrites) {
    args.push('-c', `apps.${FIGMA_CONNECTOR}.default_tools_approval_mode="approve"`);
  }
  if (localModel) args.push('--oss', '--local-provider', 'lmstudio', '-m', localModel);
  else if (model) args.push('-m', model);
  args.push('-');

  return new Promise(resolve => {
    const child = spawn(bin, args, { cwd: os.tmpdir(), env: childEnv(bin), stdio: ['pipe', 'pipe', 'pipe'] });
    let lastMessage = ''; let stderr = ''; let lastError = ''; let buffer = ''; let cancelled = false; let timedOut = false;
    const stop = () => { cancelled = true; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 3000).unref(); };
    if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    timer.unref();

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim().startsWith('{')) continue;
        let event; try { event = JSON.parse(line); } catch { continue; }
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') lastMessage = event.item.text || lastMessage;
        if (event.type === 'error' || event.type === 'turn.failed') lastError = event.message || event.error?.message || lastError;
        onEvent?.(event);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
    child.on('error', err => { clearTimeout(timer); resolve({ code: -1, errorText: err.message }); });
    child.on('close', code => {
      clearTimeout(timer);
      const configError = /Error loading config[^\n]*(\n[^\n]+)?/.exec(stderr)?.[0];
      resolve({ code, lastMessage, cancelled, timedOut, configError: configError ? configError.replace(/\s+/g, ' ').trim() : null, errorText: lastError || stderr.split('\n').filter(l => /error/i.test(l)).slice(-2).join(' ').slice(0, 400) });
    });
    child.stdin.end(prompt);
  });
}
