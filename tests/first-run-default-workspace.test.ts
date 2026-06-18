import fs from "fs";
import os from "os";
import path from "path";
import YAML from "js-yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("first run default workspace", () => {
  let tmpDir;
  let homeDir;
  let productDir;
  let hanakoHome;
  let homedirSpy;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-first-run-workspace-"));
    homeDir = path.join(tmpDir, "home");
    productDir = path.join(tmpDir, "product");
    hanakoHome = path.join(tmpDir, ".hanako");
    fs.mkdirSync(homeDir, { recursive: true });
    fs.mkdirSync(productDir, { recursive: true });
    fs.writeFileSync(
      path.join(productDir, "config.example.yaml"),
      [
        "agent:",
        "  name: LearnOS",
        "  yuan: hanako",
        "user:",
        '  name: ""',
        "models:",
        '  chat: ""',
      ].join("\n"),
      "utf-8",
    );
    homedirSpy = vi.spyOn(os, "homedir").mockReturnValue(homeDir);
  });

  afterEach(() => {
    homedirSpy?.mockRestore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.resetModules();
  });

  it("seeds a LearnOS default assistant with the desktop OH-WorkSpace, enabled memory, and disabled patrol defaults", async () => {
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    const workspace = path.join(homeDir, "Desktop", "OH-WorkSpace");
    const cfgPath = path.join(hanakoHome, "agents", "learnos", "config.yaml");
    const cfg = YAML.load(fs.readFileSync(cfgPath, "utf-8"));

    expect(fs.statSync(workspace).isDirectory()).toBe(true);
    expect(cfg.agent.name).toBe("LearnOS");
    expect(cfg.agent.yuan).toBe("hanako");
    expect(cfg.desk.home_folder).toBe(workspace);
    expect(cfg.desk.heartbeat_enabled).toBe(false);
    expect(cfg.desk.heartbeat_interval).toBe(31);
    expect(cfg.memory.enabled).toBe(true);
    expect(fs.existsSync(path.join(hanakoHome, "agents", "hanako"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(hanakoHome, "user", "preferences.json"), "utf-8"))).toMatchObject({
      primaryAgent: "learnos",
    });
  });

  it("keeps userName as a dynamic identity placeholder for first-run LearnOS", async () => {
    fs.mkdirSync(path.join(productDir, "identity-templates"), { recursive: true });
    fs.writeFileSync(
      path.join(productDir, "identity-templates", "learnos.md"),
      "# {{agentName}}\n\n{{userName}}'s learning partner.\n",
      "utf-8",
    );
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    const identity = fs.readFileSync(
      path.join(hanakoHome, "agents", "learnos", "identity.md"),
      "utf-8",
    );
    expect(identity).toContain("# {{agentName}}");
    expect(identity).toContain("{{userName}}'s learning partner.");
    expect(identity).not.toContain("\n\n's learning partner.");
  });

  it("repairs a half-initialized default learnos agent directory", async () => {
    fs.mkdirSync(path.join(hanakoHome, "agents", "learnos", "memory"), { recursive: true });
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    const cfgPath = path.join(hanakoHome, "agents", "learnos", "config.yaml");
    const cfg = YAML.load(fs.readFileSync(cfgPath, "utf-8"));
    expect(cfg.agent.name).toBe("LearnOS");
    expect(fs.statSync(path.join(hanakoHome, "agents", "learnos", "sessions")).isDirectory()).toBe(true);
  });

  it("repairs a half-initialized legacy hanako agent directory without creating learnos", async () => {
    fs.mkdirSync(path.join(hanakoHome, "agents", "hanako", "memory"), { recursive: true });
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    const cfgPath = path.join(hanakoHome, "agents", "hanako", "config.yaml");
    const cfg = YAML.load(fs.readFileSync(cfgPath, "utf-8"));
    expect(cfg.agent.name).toBe("LearnOS");
    expect(fs.statSync(path.join(hanakoHome, "agents", "hanako", "sessions")).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(hanakoHome, "user", "preferences.json"), "utf-8"))).toMatchObject({
      primaryAgent: "hanako",
    });
  });

  it("keeps startup alive and reports non-default agent directories without config.yaml", async () => {
    fs.mkdirSync(path.join(hanakoHome, "agents", "kon", "phone", "conversations"), { recursive: true });
    const { ensureFirstRun } = await import("../core/first-run.ts");

    const report = ensureFirstRun(hanakoHome, productDir);

    expect(report.invalidAgentDirs).toEqual([
      { id: "kon", reason: "config_missing" },
    ]);
    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos", "config.yaml"))).toBe(true);
    expect(fs.existsSync(path.join(hanakoHome, "agents", "kon", "pinned.md"))).toBe(false);
    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos", "pinned.md"))).toBe(true);
  });

  it("keeps startup alive and reports non-default agent directories with unreadable config.yaml", async () => {
    const brokenDir = path.join(hanakoHome, "agents", "broken-agent");
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, "config.yaml"), "agent: [unclosed\n", "utf-8");
    const { ensureFirstRun } = await import("../core/first-run.ts");

    const report = ensureFirstRun(hanakoHome, productDir);

    expect(report.invalidAgentDirs).toHaveLength(1);
    expect(report.invalidAgentDirs[0].id).toBe("broken-agent");
    expect(report.invalidAgentDirs[0].reason).toBe("config_unreadable");
    expect(fs.readFileSync(path.join(brokenDir, "config.yaml"), "utf-8")).toBe("agent: [unclosed\n");
    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos", "config.yaml"))).toBe(true);
  });

  it("backs up an unreadable legacy hanako config before reseeding", async () => {
    const hanakoDir = path.join(hanakoHome, "agents", "hanako");
    fs.mkdirSync(hanakoDir, { recursive: true });
    fs.writeFileSync(path.join(hanakoDir, "config.yaml"), "agent: [unclosed\n", "utf-8");
    const { ensureFirstRun } = await import("../core/first-run.ts");

    const report = ensureFirstRun(hanakoHome, productDir);

    const cfg = YAML.load(fs.readFileSync(path.join(hanakoDir, "config.yaml"), "utf-8"));
    expect(cfg.agent.name).toBe("LearnOS");
    expect(report.repairedDefaultAgent).toBe(true);
    const backups = fs.readdirSync(hanakoDir).filter((name) => name.startsWith("config.yaml.broken-"));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(path.join(hanakoDir, backups[0]), "utf-8")).toBe("agent: [unclosed\n");
  });

  it("uses an existing valid legacy hanako agent as primary without seeding learnos", async () => {
    const hanakoDir = path.join(hanakoHome, "agents", "hanako");
    fs.mkdirSync(hanakoDir, { recursive: true });
    fs.writeFileSync(path.join(hanakoDir, "config.yaml"), "agent:\n  name: Hanako\n", "utf-8");
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(hanakoHome, "user", "preferences.json"), "utf-8"))).toMatchObject({
      primaryAgent: "hanako",
    });
  });

  it("uses an existing valid custom agent as primary without inventing learnos", async () => {
    const customDir = path.join(hanakoHome, "agents", "custom-agent");
    fs.mkdirSync(customDir, { recursive: true });
    fs.writeFileSync(path.join(customDir, "config.yaml"), "agent:\n  name: Custom\n", "utf-8");
    const { ensureFirstRun } = await import("../core/first-run.ts");

    ensureFirstRun(hanakoHome, productDir);

    expect(fs.existsSync(path.join(hanakoHome, "agents", "learnos"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(hanakoHome, "user", "preferences.json"), "utf-8"))).toMatchObject({
      primaryAgent: "custom-agent",
    });
  });

  it("does not report valid or tombstoned agent directories as invalid", async () => {
    const validDir = path.join(hanakoHome, "agents", "custom-agent");
    fs.mkdirSync(validDir, { recursive: true });
    fs.writeFileSync(path.join(validDir, "config.yaml"), "agent:\n  name: Custom\n", "utf-8");
    const tombstoneDir = path.join(hanakoHome, "agents", "deleted-agent");
    fs.mkdirSync(tombstoneDir, { recursive: true });
    fs.writeFileSync(path.join(tombstoneDir, "config.yaml"), "agent:\n  name: Gone\n", "utf-8");
    fs.writeFileSync(path.join(tombstoneDir, ".deleted-agent.json"), JSON.stringify({ version: 1 }), "utf-8");
    const { ensureFirstRun } = await import("../core/first-run.ts");

    const report = ensureFirstRun(hanakoHome, productDir);

    expect(report.invalidAgentDirs).toEqual([]);
  });
});
