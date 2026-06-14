const fs = require('fs');
const cp = require('child_process');
const path = require('path');
const cwd = process.cwd();
const logDir = path.join(cwd, 'build', 'p0-smoke-logs');
fs.mkdirSync(logDir, { recursive: true });
const out = fs.openSync(path.join(logDir, 'electron-vite-cdp.out.log'), 'a');
const err = fs.openSync(path.join(logDir, 'electron-vite-cdp.err.log'), 'a');
const child = cp.spawn('npm.cmd', ['run', 'start:vite', '--', '--remote-debugging-port=9223'], {
  cwd,
  detached: true,
  stdio: ['ignore', out, err],
  windowsHide: true,
  shell: true,
});
child.unref();
console.log(JSON.stringify({ pid: child.pid, out: path.join(logDir, 'electron-vite-cdp.out.log'), err: path.join(logDir, 'electron-vite-cdp.err.log') }));
