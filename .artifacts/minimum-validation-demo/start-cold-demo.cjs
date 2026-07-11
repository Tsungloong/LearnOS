const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const captureDir = path.join(__dirname, 'live-capture');
const runtimeHome = path.join(root, '.cache', 'learnos-min-demo-20260711-0015');
fs.mkdirSync(captureDir, { recursive: true });

const env = {};
const canonicalKeys = new Map();
for (const [rawKey, value] of Object.entries(process.env)) {
  if (value == null) continue;
  const lower = rawKey.toLowerCase();
  const existing = canonicalKeys.get(lower);
  if (existing) delete env[existing];
  const key = lower === 'path' ? 'Path' : rawKey;
  env[key] = String(value);
  canonicalKeys.set(lower, key);
}
env.LEARNOS_HOME = runtimeHome;
env.HANA_HOME = runtimeHome;
env.LEARNOS_IMPORT_HANA_HOME = '0';

const stdout = fs.openSync(path.join(captureDir, 'cold-dev.out.log'), 'a');
const stderr = fs.openSync(path.join(captureDir, 'cold-dev.err.log'), 'a');
const child = spawn(process.execPath, ['scripts/dev-web.js'], {
  cwd: root,
  env,
  detached: true,
  windowsHide: true,
  stdio: ['ignore', stdout, stderr],
});
child.unref();
fs.closeSync(stdout);
fs.closeSync(stderr);
process.stdout.write(`${child.pid}\n`);
