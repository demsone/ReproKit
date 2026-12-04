// API keys live in the macOS login Keychain. Keys go in over stdin so they never appear in `ps`.
import { execFile, spawn } from 'node:child_process';

const SERVICE = process.env.STYLE_FOUNDRY_KEYCHAIN_SERVICE || 'Style Foundry';
const ACCOUNT = /^[a-z0-9-]+$/;

function run(args) {
  return new Promise(resolve => {
    execFile('/usr/bin/security', args, { timeout: 15000 }, (err, stdout) => resolve({ ok: !err, stdout: stdout || '' }));
  });
}

const account = id => {
  if (!ACCOUNT.test(id)) throw new Error('Invalid provider id.');
  return `provider-${id}`;
};

export async function getKey(id) {
  const r = await run(['find-generic-password', '-s', SERVICE, '-a', account(id), '-w']);
  return r.ok ? r.stdout.replace(/\n$/, '') : null;
}

export async function hasKey(id) {
  return (await run(['find-generic-password', '-s', SERVICE, '-a', account(id)])).ok;
}

export function setKey(id, key) {
  const clean = String(key).trim();
  if (!clean || /["\\\n\r]/.test(clean)) return Promise.reject(new Error('That does not look like an API key.'));
  return new Promise((resolve, reject) => {
    const p = spawn('/usr/bin/security', ['-i'], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.on('error', reject);
    p.on('exit', code => (code === 0 ? resolve() : reject(new Error('The Keychain refused the key.'))));
    p.stdin.end(`add-generic-password -U -s "${SERVICE}" -a "${account(id)}" -l "${SERVICE}: ${id}" -w "${clean}"\n`);
  });
}

export async function deleteKey(id) {
  await run(['delete-generic-password', '-s', SERVICE, '-a', account(id)]);
}
