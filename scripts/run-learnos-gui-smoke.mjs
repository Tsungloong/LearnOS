#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { prepareLearnOSSmokeIsolation } from "./learnos-smoke-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BUILD_DIR = process.env.HANA_EDUCATION_BUILD_DIR || path.join(ROOT, "build");
const OUTPUT_PATH = path.join(BUILD_DIR, "education-smoke-status.json");
const TIMEOUT_MS = Number(process.env.LEARNOS_GUI_SMOKE_TIMEOUT_MS || 90_000);
const RESERVED_PORTS = new Set();
const RENDERER_PORT = reservePort(Number(process.env.LEARNOS_GUI_SMOKE_RENDERER_PORT || await findFreePort(RESERVED_PORTS)));
const CDP_PORT = reservePort(Number(process.env.LEARNOS_GUI_SMOKE_CDP_PORT || await findFreePort(RESERVED_PORTS)));
const SERVER_PORT = reservePort(Number(process.env.LEARNOS_GUI_SMOKE_SERVER_PORT || await findFreePort(RESERVED_PORTS)));
const STARTED_AT = new Date().toISOString();
const DEFAULT_SMOKE_HOME = path.join(BUILD_DIR, `learnos-gui-smoke-home-${Date.now()}-${process.pid}`);

const isolation = prepareLearnOSSmokeIsolation(process.env, {
  smokeHome: process.env.LEARNOS_GUI_SMOKE_HOME || DEFAULT_SMOKE_HOME,
});
writeSmokeServerNetworkConfig(isolation.learnosHome, SERVER_PORT);
const realLegacyHomeSnapshot = snapshotPath(isolation.realLegacyHome);
const artifactDir = path.join(BUILD_DIR, "learnos-gui-smoke-artifacts");
const rendererLog = path.join(artifactDir, "renderer.log");
const electronLog = path.join(artifactDir, "electron.log");
const screenshot = path.join(artifactDir, "onboarding-name-step.png");
const consoleLog = path.join(artifactDir, "console.json");
const launchMarker = path.join(isolation.learnosHome, "diagnostics", "desktop-launch", "launch-marker.json");
const launchMarkerArtifact = path.join(artifactDir, "launch-marker.json");
const children = [];
const checks = [];
const consoleEvents = [];
let cleanupNote = "";

fs.mkdirSync(artifactDir, { recursive: true });

function npmCommand() {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function spawnLogged(label, args, logFile, extraEnv = {}) {
  const out = fs.createWriteStream(logFile, { flags: "a" });
  const command = npmCommand();
  const spawnCommand = process.platform === "win32" ? "cmd.exe" : command;
  const spawnArgs = process.platform === "win32"
    ? ["/d", "/s", "/c", [command, ...args.map(windowsCmdQuote)].join(" ")]
    : args;
  const child = spawn(spawnCommand, spawnArgs, {
    cwd: ROOT,
    env: sanitizeEnv({
      ...process.env,
      ...extraEnv,
      LEARNOS_HOME: isolation.learnosHome,
      HANA_HOME: isolation.learnosHome,
      LEARNOS_IMPORT_HANA_HOME: "0",
    }),
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  children.push(child);
  child.stdout?.pipe(out);
  child.stderr?.pipe(out);
  child.once("exit", (code, signal) => {
    out.write(`\n[${label}] exited code=${code} signal=${signal}\n`);
    out.end();
  });
  return child;
}

function windowsCmdQuote(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_:/=.,@+-]+$/.test(text)) return text;
  return `"${text.replaceAll('"', '\\"')}"`;
}

function sanitizeEnv(env) {
  const clean = {};
  for (const [key, value] of Object.entries(env)) {
    if (!key || key.startsWith("=") || value == null) continue;
    clean[key] = String(value);
  }
  return clean;
}

async function main() {
  let status = "blocked";
  let blocker = "";
  try {
    assertEnv();
    spawnLogged("renderer", ["run", "dev:renderer", "--", "--host", "127.0.0.1", "--port", String(RENDERER_PORT)], rendererLog);
    await waitForHttp(`http://127.0.0.1:${RENDERER_PORT}/onboarding.html`, "renderer");
    addCheck("renderer-ready", "passed", `http://127.0.0.1:${RENDERER_PORT}/onboarding.html`);

    spawnLogged("electron", ["run", "start:vite", "--", `--remote-debugging-port=${CDP_PORT}`], electronLog, {
      VITE_DEV_URL: `http://127.0.0.1:${RENDERER_PORT}`,
    });
    const pageTarget = await waitForElectronPage();
    addCheck("electron-cdp-target", "passed", pageTarget.url);

    const client = await connectCdp(pageTarget.webSocketDebuggerUrl);
    try {
      await cdp(client, "Runtime.enable");
      await cdp(client, "Page.enable");
      await cdp(client, "Log.enable");
      client.onEvent((event) => {
        if (event.method === "Runtime.consoleAPICalled" || event.method === "Log.entryAdded") {
          consoleEvents.push(event.params);
        }
      });

      await waitForDom(client);
      const welcomeText = await bodyText(client);
      assertVisibleText(welcomeText, "welcome", { requireLearnOS: true });
      addCheck("welcome-visible-brand", "passed", "Welcome body is non-empty and LearnOS branded.");

      await clickWelcomePrimary(client);
      await waitForNameStep(client);
      const nameText = await bodyText(client);
      assertVisibleText(nameText, "name-step");
      addCheck("name-step-visible-brand", "passed", "Name step is non-empty and has no legacy product text.");

      const screenshotData = await cdp(client, "Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      fs.writeFileSync(screenshot, Buffer.from(screenshotData.data, "base64"));
      addCheck("screenshot", "passed", path.relative(ROOT, screenshot));

      const marker = JSON.parse(fs.readFileSync(launchMarker, "utf-8"));
      const markerHome = marker?.payload?.hanakoHome;
      if (path.resolve(markerHome) !== path.resolve(isolation.learnosHome)) {
        throw new Error(`Launch marker used unexpected runtime home: ${markerHome}`);
      }
      fs.copyFileSync(launchMarker, launchMarkerArtifact);
      addCheck("launch-marker-home", "passed", path.relative(ROOT, launchMarkerArtifact));

      const finalSnapshot = snapshotPath(isolation.realLegacyHome);
      if (JSON.stringify(realLegacyHomeSnapshot) !== JSON.stringify(finalSnapshot)) {
        throw new Error(`Real legacy home changed during smoke: ${isolation.realLegacyHome}`);
      }
      addCheck("real-legacy-home-unchanged", "passed", isolation.realLegacyHome);

      const criticalConsoleEvents = consoleEvents.filter((event) => isCriticalConsoleEvent(event));
      if (criticalConsoleEvents.length > 0) {
        throw new Error(`Critical console events found: ${criticalConsoleEvents.length}`);
      }
      addCheck("console-clean", "passed", `${consoleEvents.length} console/log events captured.`);
      status = "passed";
    } finally {
      client?.close?.();
    }
  } catch (err) {
    blocker = err instanceof Error ? err.message : String(err);
    addCheck("blocked", "blocked", blocker);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(consoleLog, JSON.stringify(consoleEvents, null, 2) + "\n", "utf-8");
    await cleanup();
    writeStatus(status, blocker);
  }
}

function assertEnv() {
  if (process.env.LEARNOS_IMPORT_HANA_HOME === "1") {
    throw new Error("LEARNOS_IMPORT_HANA_HOME must not be 1 for GUI smoke.");
  }
  if (path.resolve(isolation.learnosHome) !== path.resolve(isolation.hanaHome)) {
    throw new Error("LEARNOS_HOME and HANA_HOME must resolve to the same smoke home.");
  }
}

function addCheck(id, status, evidence, notes = "") {
  checks.push({ id, status, evidence, notes });
}

function assertVisibleText(text, label, { requireLearnOS = false } = {}) {
  const summary = summarizeVisibleText(text);
  if (!text || text.trim().length < 8) throw new Error(`${label} body text is blank. text="${summary}"`);
  if (requireLearnOS && !containsLearnOSBrand(text)) throw new Error(`${label} does not show LearnOS. text="${summary}"`);
  if (/HanaAgent|Hanako/.test(text)) throw new Error(`${label} still shows legacy text. text="${summary}"`);
  if (/vite|react error|runtime error/i.test(text)) throw new Error(`${label} appears to show a framework error overlay. text="${summary}"`);
}

function containsLearnOSBrand(text) {
  return /\blearnos\b/i.test(String(text || ""));
}

function summarizeVisibleText(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 240);
}

async function waitForDom(client) {
  await waitUntil(async () => {
    const text = await bodyText(client);
    return text && text.trim().length > 0;
  }, "Electron DOM to become non-empty");
}

async function waitForNameStep(client) {
  await waitUntil(async () => {
    const result = await cdp(client, "Runtime.evaluate", {
      expression: `
        (() => {
          const inputCount = document.querySelectorAll('input').length;
          const dots = [...document.querySelectorAll('.onboarding-dot')];
          const secondDotActive = dots[1]?.classList.contains('active') === true;
          return { inputCount, secondDotActive };
        })()
      `,
      returnByValue: true,
    });
    const value = result?.result?.value || {};
    return value.secondDotActive === true || Number(value.inputCount || 0) >= 1;
  }, "onboarding name step");
}

async function bodyText(client) {
  const result = await cdp(client, "Runtime.evaluate", {
    expression: "document.body?.innerText || ''",
    returnByValue: true,
  });
  return String(result?.result?.value || "");
}

async function clickWelcomePrimary(client) {
  const result = await cdp(client, "Runtime.evaluate", {
    expression: `
      (() => {
        const candidates = [...document.querySelectorAll('.onboarding-actions .ob-btn-primary, button.ob-btn-primary')];
        const button = candidates.find((node) => node.innerText && node.offsetParent !== null && !node.disabled);
        if (!button) return false;
        button.click();
        return true;
      })()
    `,
    returnByValue: true,
  });
  if (result?.result?.value !== true) {
    throw new Error("Could not click onboarding welcome primary action.");
  }
}

async function waitForElectronPage() {
  return waitUntil(async () => {
    const targets = await fetchJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
    return targets.find((target) => (
      target.type === "page"
      && target.webSocketDebuggerUrl
      && String(target.url || "").includes("onboarding.html")
    ));
  }, "Electron onboarding CDP target");
}

async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const eventHandlers = new Set();

  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });

  ws.on("message", (raw) => {
    const message = JSON.parse(String(raw));
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)));
      else resolve(message.result || {});
      return;
    }
    for (const handler of eventHandlers) handler(message);
  });

  return {
    send(method, params = {}) {
      const id = nextId++;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
    },
    onEvent(handler) {
      eventHandlers.add(handler);
    },
    close() {
      try { ws.close(); } catch {}
    },
  };
}

function cdp(client, method, params = {}) {
  return client.send(method, params);
}

async function waitForHttp(url, label) {
  await waitUntil(async () => {
    try {
      const res = await fetch(url);
      return res.ok;
    } catch {
      return false;
    }
  }, label);
}

async function waitUntil(fn, label) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < TIMEOUT_MS) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const suffix = lastError ? ` Last error: ${lastError instanceof Error ? lastError.message : String(lastError)}` : "";
  throw new Error(`Timed out waiting for ${label}.${suffix}`);
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

function isCriticalConsoleEvent(event) {
  const level = String(event?.type || event?.entry?.level || "");
  const text = JSON.stringify(event);
  if (/(React DevTools|Download the React DevTools|vite|WebSocket connection)/i.test(text)) return false;
  return /error|exception|assert/i.test(level) || /uncaught|runtime error|failed to load/i.test(text);
}

function snapshotPath(target) {
  try {
    const stat = fs.statSync(target);
    return {
      exists: true,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      isDirectory: stat.isDirectory(),
    };
  } catch {
    return { exists: false };
  }
}

function writeStatus(automatedStatus, blocker) {
  const finishedAt = new Date().toISOString();
  const status = {
    generatedAt: finishedAt,
    automatedStatus,
    sourceOfTruth: "automated-gui-cdp",
    automation: {
      script: "scripts/run-learnos-gui-smoke.mjs",
      startedAt: STARTED_AT,
      finishedAt,
      cdpPort: CDP_PORT,
      rendererPort: RENDERER_PORT,
      serverPort: SERVER_PORT,
      pids: children.map((child) => child.pid).filter(Boolean),
      cleanupNote,
    },
    runtimeIsolation: {
      learnosHome: isolation.learnosHome,
      hanaHome: isolation.hanaHome,
      realLegacyHome: isolation.realLegacyHome,
      legacyImportEnabled: false,
      realLegacyHomeSnapshot,
    },
    checks,
    artifacts: {
      screenshot: fs.existsSync(screenshot) ? screenshot : "",
      consoleLog,
      launchMarker: fs.existsSync(launchMarkerArtifact) ? launchMarkerArtifact : "",
      rendererLog,
      electronLog,
    },
    blocker,
  };
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(status, null, 2) + "\n", "utf-8");
  console.log(`[learnos-gui-smoke] ${automatedStatus}: wrote ${path.relative(ROOT, OUTPUT_PATH)}`);
}

async function cleanup() {
  for (const child of [...children].reverse()) {
    await terminateProcessTree(child.pid);
  }
  for (const pid of getKnownServerPids()) {
    await terminateProcessTree(pid);
  }
  if (process.env.LEARNOS_GUI_SMOKE_KEEP_HOME !== "1" && process.exitCode !== 1) {
    try {
      await retry(() => fs.rmSync(isolation.learnosHome, { recursive: true, force: true, maxRetries: 2, retryDelay: 300 }), 5, 500);
      cleanupNote = "smoke home removed";
    } catch (err) {
      cleanupNote = `smoke home retained after cleanup error: ${err instanceof Error ? err.message : String(err)}`;
      addCheck("cleanup-retained-home", "passed", isolation.learnosHome, cleanupNote);
    }
  }
}

function getKnownServerPids() {
  const pids = new Set();
  for (const relPath of [
    "server-info.json",
    path.join("diagnostics", "desktop-launch", "launch-marker.json"),
  ]) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(isolation.learnosHome, relPath), "utf-8"));
      const pid = Number(data?.pid ?? data?.payload?.pid);
      if (Number.isInteger(pid) && pid > 0) pids.add(pid);
    } catch {}
  }
  return [...pids];
}

async function retry(fn, attempts, delayMs) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return fn();
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

async function terminateProcessTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const ps = spawn("powershell.exe", [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `
          $root = ${JSON.stringify(String(pid))};
          $seen = @{};
          function Stop-Tree([int]$id) {
            if ($seen.ContainsKey($id)) { return }
            $seen[$id] = $true
            Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $id } | ForEach-Object { Stop-Tree $_.ProcessId }
            Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
          }
          Stop-Tree ([int]$root)
        `,
      ], { windowsHide: true, stdio: "ignore" });
      ps.once("exit", resolve);
      ps.once("error", resolve);
    });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try { process.kill(pid, "SIGTERM"); } catch {}
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try { process.kill(pid, "SIGKILL"); } catch {}
  }
}

function reservePort(port) {
  RESERVED_PORTS.add(port);
  return port;
}

function writeSmokeServerNetworkConfig(smokeHome, port) {
  fs.mkdirSync(smokeHome, { recursive: true });
  fs.writeFileSync(path.join(smokeHome, "server-network.json"), JSON.stringify({
    schemaVersion: 1,
    mode: "loopback",
    listenHost: "127.0.0.1",
    listenPort: port,
    customRemote: { enabled: false, baseUrl: null, wsUrl: null },
    createdAt: STARTED_AT,
    updatedAt: STARTED_AT,
  }, null, 2) + "\n", "utf-8");
}

async function findFreePort(exclude = new Set()) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(async () => {
        if (exclude.has(address.port)) resolve(await findFreePort(exclude));
        else resolve(address.port);
      });
    });
  });
}

await main();
process.exit(process.exitCode || 0);
