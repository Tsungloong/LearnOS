import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LEGACY_SURFACES = ["bridge", "channels", "dm", "character-cards", "diary"];
const LEGACY_ROUTE_REGISTRATION_ORDER = ["character-cards", "channels", "dm", "bridge", "diary"];

vi.mock("../lib/diary/diary-writer.ts", () => ({
  writeDiary: vi.fn(async (opts) => {
    const filePath = path.join(opts.cwd, "OH-Works", "diary", "2026-07-06.md");
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, "# diary\n", "utf-8");
    return { filePath, content: "# diary\n", logicalDate: "2026-07-06" };
  }),
}));

describe("LearnOS legacy surfaces", () => {
  let originalShowLegacySurfaces;
  let tempRoot;

  beforeEach(() => {
    originalShowLegacySurfaces = process.env.LEARNOS_SHOW_LEGACY_SURFACES;
    delete process.env.LEARNOS_SHOW_LEGACY_SURFACES;
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-legacy-surfaces-"));
  });

  afterEach(() => {
    if (originalShowLegacySurfaces === undefined) {
      delete process.env.LEARNOS_SHOW_LEGACY_SURFACES;
    } else {
      process.env.LEARNOS_SHOW_LEGACY_SURFACES = originalShowLegacySurfaces;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("hides configured legacy surfaces by default and skips their route registration", async () => {
    const { isLegacySurfaceHidden } = await import("../core/legacy-surfaces.ts");
    const { registerLegacyApiRoutes } = await import("../server/legacy-api-routes.ts");

    for (const surface of LEGACY_SURFACES) {
      expect(isLegacySurfaceHidden(surface)).toBe(true);
    }

    const registered: string[] = [];
    registerLegacyApiRoutes(makeRouteApp(registered), makeDeps(), makeFactories() as any);

    expect(registered).toEqual([]);
  });

  it("restores configured legacy route registration when the escape env is enabled", async () => {
    process.env.LEARNOS_SHOW_LEGACY_SURFACES = "1";
    const { isLegacySurfaceHidden } = await import("../core/legacy-surfaces.ts");
    const { registerLegacyApiRoutes } = await import("../server/legacy-api-routes.ts");

    for (const surface of LEGACY_SURFACES) {
      expect(isLegacySurfaceHidden(surface)).toBe(false);
    }

    const registered: string[] = [];
    registerLegacyApiRoutes(makeRouteApp(registered), makeDeps(), makeFactories() as any);

    expect(registered).toEqual(LEGACY_ROUTE_REGISTRATION_ORDER);
  });

  it("makes writeDiary a no-op while diary is hidden and restores writes when enabled", async () => {
    const { HanaEngine } = await import("../core/engine.ts");
    const { writeDiary } = await import("../lib/diary/diary-writer.ts");

    const hiddenResult = await HanaEngine.prototype.writeDiary.call(makeEngineForDiary(tempRoot));

    expect(hiddenResult).toEqual({
      skipped: true,
      reason: "legacy_surface_hidden",
      surface: "diary",
    });
    expect(writeDiary).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(tempRoot, "OH-Works"))).toBe(false);

    process.env.LEARNOS_SHOW_LEGACY_SURFACES = "1";

    const visibleResult = await HanaEngine.prototype.writeDiary.call(makeEngineForDiary(tempRoot));

    expect(writeDiary).toHaveBeenCalledTimes(1);
    expect(visibleResult).toMatchObject({
      filePath: expect.stringContaining(path.join("OH-Works", "diary", "2026-07-06.md")),
      content: "# diary\n",
      logicalDate: "2026-07-06",
    });
    expect(fs.existsSync(visibleResult.filePath)).toBe(true);
  });
});

function makeRouteApp(registered: string[]) {
  return {
    route(prefix, route) {
      expect(prefix).toBe("/api");
      registered.push(route.surface);
      return this;
    },
  };
}

function makeDeps() {
  return {
    engine: { id: "engine" },
    hub: { id: "hub" },
    bridgeManagerRef: { id: "bridge" },
  };
}

function makeFactories() {
  return {
    characterCards: () => ({ surface: "character-cards" }),
    channels: () => ({ surface: "channels" }),
    dm: () => ({ surface: "dm" }),
    bridge: () => ({ surface: "bridge" }),
    diary: () => ({ surface: "diary" }),
  };
}

function makeEngineForDiary(cwd: string) {
  return {
    currentSessionPath: null,
    homeCwd: cwd,
    activityStore: null,
    emitDevLog: vi.fn(),
    _models: {
      resolveModelWithCredentials: vi.fn(() => ({ id: "model" })),
      modelRegistry: {
        getApiKeyAndHeaders: vi.fn(),
      },
    },
    agent: {
      memoryTicker: null,
      config: { models: { chat: "model" } },
      memoryModel: "model",
      summaryManager: {},
      personality: "persona",
      memoryMdPath: path.join(cwd, "memory.md"),
      userName: "User",
      agentName: "Tutor",
      sessionDir: path.join(cwd, "sessions"),
      isSessionMemoryEnabledFor: vi.fn(() => true),
    },
  };
}
