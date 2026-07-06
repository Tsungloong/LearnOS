import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import viteServerConfig from "../vite.config.server.js";
import { applyDevEnvironment } from "../scripts/dev-env.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

function ensureMainBundle() {
  const bundlePath = path.join(ROOT, "desktop", "main.bundle.cjs");
  if (!fs.existsSync(bundlePath)) {
    execFileSync(process.execPath, [
      path.join(ROOT, "node_modules", "vite", "bin", "vite.js"),
      "build",
      "--config",
      path.join(ROOT, "vite.config.main.js"),
    ], {
      cwd: ROOT,
      stdio: "pipe",
    });
  }
  return fs.readFileSync(bundlePath, "utf-8");
}

describe("local startup contract", () => {
  it("start scripts build theme bundle before launching Electron", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf-8"));
    expect(pkg.scripts.start).toContain("build:theme");
    expect(pkg.scripts["start:dev"]).toContain("build:theme");
  });

  it("dev Electron launcher passes a dedicated Node runtime to main process", () => {
    const launchJs = fs.readFileSync(path.join(ROOT, "scripts", "launch.js"), "utf-8");
    const devEnvJs = fs.readFileSync(path.join(ROOT, "scripts", "dev-env.js"), "utf-8");
    const mainCjs = fs.readFileSync(path.join(ROOT, "desktop", "main.cjs"), "utf-8");

    expect(launchJs).toContain('from "./dev-env.js"');
    expect(launchJs).toContain("applyDevEnvironment(process.env)");
    expect(devEnvJs).toContain("HANA_DEV_NODE_BIN");
    expect(mainCjs).toContain("HANA_DEV_NODE_BIN");

    const env = applyDevEnvironment({}, { nodeBin: "/tmp/hana-node" });
    expect(env.HANA_DEV_NODE_BIN).toBe("/tmp/hana-node");
  });

  it("server configures Pi SDK from HANA_HOME and CLI stays server-first", () => {
    const cliSource = fs.readFileSync(path.join(ROOT, "index.js"), "utf-8");
    const cliEntrySource = fs.readFileSync(path.join(ROOT, "cli", "entry.ts"), "utf-8");
    const launchSource = fs.readFileSync(path.join(ROOT, "scripts", "launch.js"), "utf-8");
    const serverSource = fs.readFileSync(path.join(ROOT, "server", "index.ts"), "utf-8");

    expect(cliSource).toContain("./cli/entry.ts");
    expect(cliSource).not.toContain("HanaEngine");
    expect(cliEntrySource).not.toContain("HanaEngine");
    expect(launchSource).toContain('"cli/entry.ts"');
    expect(serverSource).toContain("ensureHanaPiSdkDirs(hanakoHome)");
    expect(serverSource).toContain("configureProcessPiSdkEnv(hanakoHome)");
  });

  it("desktop main propagates Hana-owned Pi SDK env to the spawned server", () => {
    const mainCjs = fs.readFileSync(path.join(ROOT, "desktop", "main.cjs"), "utf-8");

    expect(mainCjs).toContain("resolveRuntimeHome(process.env.LEARNOS_HOME || process.env.HANA_HOME)");
    expect(mainCjs).toContain("process.env.LEARNOS_HOME = hanakoHome");
    expect(mainCjs).toContain("ensureHanaPiSdkDirs(hanakoHome)");
    expect(mainCjs).toContain("configureProcessPiSdkEnv(hanakoHome)");
    expect(mainCjs).toContain("withHanaPiSdkEnv(process.env, hanakoHome)");
    expect(mainCjs).toContain("LEARNOS_HOME: hanakoHome");
  });

  it("desktop main installs the client single-instance lock before app readiness", () => {
    const mainCjs = fs.readFileSync(path.join(ROOT, "desktop", "main.cjs"), "utf-8");

    expect(mainCjs).toContain("configureClientSingleInstance(app");
    expect(mainCjs).toContain("onSecondInstance: () => showPrimaryWindow()");
    expect(mainCjs.indexOf("configureClientSingleInstance(app")).toBeLessThan(
      mainCjs.indexOf("app.whenReady()"),
    );
  });

  it("keeps jsdom external in the server bundle for packaged runtime", () => {
    const external = viteServerConfig.build?.rollupOptions?.external || [];

    expect(external).toContain("jsdom");
  });

  it("keeps the native jieba tokenizer external in the server bundle", () => {
    const external = viteServerConfig.build?.rollupOptions?.external || [];

    expect(external).toContain("@node-rs/jieba");
  });

  it("keeps workspace output helper statically bundleable in packaged server", () => {
    const source = fs.readFileSync(path.join(ROOT, "shared", "workspace-output.ts"), "utf-8");

    expect(source).toContain('from "./workspace-output.cjs"');
    expect(source).not.toContain("createRequire");
    expect(source).not.toContain('require("./workspace-output.cjs")');
  });

  it("server-only packaging emits a bundled CLI and wrapper", () => {
    const buildServer = fs.readFileSync(path.join(ROOT, "scripts", "build-server.mjs"), "utf-8");

    expect(buildServer).toContain("bundle/cli.js");
    expect(buildServer).toContain('path.join(ROOT, "cli", "entry.ts")');
    expect(buildServer).toContain('const legacyCliWrapperName = isWin ? "hana.cmd" : "hana";');
    expect(buildServer).toContain('writeCmdWrapper(legacyCliWrapperName, "hana-server.exe", "bundle\\\\cli.js");');
    expect(buildServer).toContain("[legacyCliWrapperName, cliWrapperContent]");
  });

  it("desktop packaged launch prefers the LearnOS server and keeps Hana fallback semantics", () => {
    const mainCjs = fs.readFileSync(path.join(ROOT, "desktop", "main.cjs"), "utf-8");

    expect(mainCjs).toContain('const PACKAGED_SERVER_CANDIDATES = ["learnos-server", "hana-server"];');
    expect(mainCjs).toContain("resolvePackagedServerLaunch");
    expect(mainCjs).toContain('const bin = path.join(serverRoot, platform === "win32" ? `${baseName}.exe` : baseName);');
    expect(mainCjs).toContain('isLegacyAlias: baseName !== "learnos-server"');
    expect(mainCjs).toContain("const launch = resolvePackagedServerLaunch(bundledServerRoot);");
    expect(mainCjs).toContain("serverBin = launch.bin");
    expect(mainCjs).toContain('serverArgs = launch.expectsBootstrapArg ? [path.join(bundledServerRoot, "bootstrap.js")] : [];');
    expect(mainCjs).toContain("learnos-server.exe exists (primary)");
    expect(mainCjs).toContain("hana-server.exe exists (Hana fallback alias)");
    expect(mainCjs).toContain('run learnos-server.cmd (or hana-server.cmd fallback)');
  });

  it("desktop visible shell fallbacks use LearnOS branding", () => {
    const mainCjs = fs.readFileSync(path.join(ROOT, "desktop", "main.cjs"), "utf-8");
    const mainBundle = ensureMainBundle();

    for (const source of [mainCjs, mainBundle]) {
      expect(source).toContain("LearnOS Quick Chat");
      expect(source).toContain("Show LearnOS");
      expect(source).toContain("LearnOS failed to start");
      expect(source).toContain("LearnOS Server");
      expect(source).not.toContain("Hana Quick Chat");
      expect(source).not.toContain('title: "Hana"');
      expect(source).not.toContain("Show HanaAgent");
      expect(source).not.toContain("HanaAgent failed to start");
      expect(source).not.toContain("HanaAgent Server");
    }
  });

  it("server dependency install explicitly enables native package scripts", () => {
    const buildServer = fs.readFileSync(path.join(ROOT, "scripts", "build-server.mjs"), "utf-8");

    expect(buildServer).toContain("--ignore-scripts=false");
    expect(buildServer).toContain("runBetterSqliteRuntimeSmokeIfNeeded()");
  });
});
