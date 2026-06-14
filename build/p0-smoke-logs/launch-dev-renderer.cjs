const fs = require('fs');
const cp = require('child_process');
const path = require('path');
const cwd = process.cwd();
const logDir = path.join(cwd, 'build', 'p0-smoke-logs');
fs.mkdirSync(logDir, { recursive: true });
const out = fs.openSync(path.join(logDir, 'dev-renderer.out.log'), 'a');
const err = fs.openSync(path.join(logDir, 'dev-renderer.err.log'), 'a');
const child = cp.spawn('cmd.exe', ['/d', '/s', '/c', 'npm.cmd run dev:renderer -- --host 127.0.0.1'], {
  cwd,
  detached: true,
  stdio: ['ignore', out, err],
  windowsHide: true,
});
child.unref();
console.log(JSON.stringify({ pid: child.pid, out: path.join(logDir, 'dev-renderer.out.log'), err: path.join(logDir, 'dev-renderer.err.log') }));
