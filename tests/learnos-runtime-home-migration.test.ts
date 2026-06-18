import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { prepareLearnOSHome } from "../shared/runtime-home-migration.ts";

describe("LearnOS runtime home migration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates .learnos for new installs without touching .hanako", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-new-home-"));

    try {
      const result = prepareLearnOSHome({ homeDir: root, env: {} });

      expect(result.learnosHome).toBe(path.join(root, ".learnos"));
      expect(result.legacyHome).toBe(path.join(root, ".hanako"));
      expect(result.migrated).toBe(false);
      expect(fs.statSync(result.learnosHome).isDirectory()).toBe(true);
      expect(fs.existsSync(result.legacyHome)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("copies selected legacy data once and writes a migration marker", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-import-home-"));
    const legacy = path.join(root, ".hanako");
    fs.mkdirSync(path.join(legacy, "agents"), { recursive: true });
    fs.mkdirSync(path.join(legacy, "logs"), { recursive: true });
    fs.writeFileSync(path.join(legacy, "agents", "demo.txt"), "agent\n");
    fs.writeFileSync(path.join(legacy, "logs", "debug.log"), "ignore\n");

    try {
      const result = prepareLearnOSHome({ homeDir: root, env: {}, importLegacy: true });

      expect(result.migrated).toBe(true);
      expect(fs.readFileSync(path.join(root, ".learnos", "agents", "demo.txt"), "utf-8")).toBe("agent\n");
      expect(fs.existsSync(path.join(root, ".learnos", "logs", "debug.log"))).toBe(false);
      expect(fs.existsSync(path.join(root, ".hanako", "agents", "demo.txt"))).toBe(true);

      const marker = JSON.parse(fs.readFileSync(
        path.join(root, ".learnos", "migrations", "hana-home-import.json"),
        "utf-8",
      ));
      expect(marker.source).toBe(legacy);
      expect(marker.mode).toBe("copy-selected");
      expect(marker.copied).toContain("agents");

      const second = prepareLearnOSHome({ homeDir: root, env: {}, importLegacy: true });
      expect(second.migrated).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not inspect or copy legacy Hana data unless legacy import is enabled", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-no-import-home-"));
    const legacy = path.join(root, ".hanako");
    const learnos = path.join(root, ".learnos");
    const touchedLegacyPaths: string[] = [];
    const rememberLegacyPath = (input: fs.PathLike) => {
      const candidate = path.resolve(String(input));
      if (candidate === legacy || candidate.startsWith(`${legacy}${path.sep}`)) {
        touchedLegacyPaths.push(candidate);
      }
    };

    const existsSpy = vi.spyOn(fs, "existsSync").mockImplementation((input) => {
      rememberLegacyPath(input);
      return false;
    });
    const cpSpy = vi.spyOn(fs, "cpSync");
    const readSpy = vi.spyOn(fs, "readFileSync");
    const writeSpy = vi.spyOn(fs, "writeFileSync");
    const mkdirSpy = vi.spyOn(fs, "mkdirSync").mockImplementation((input, options) => {
      rememberLegacyPath(input);
      return undefined as any;
    });

    try {
      const result = prepareLearnOSHome({
        homeDir: root,
        env: {
          LEARNOS_HOME: learnos,
          HANA_HOME: legacy,
        },
        importLegacy: false,
      });

      expect(result.learnosHome).toBe(learnos);
      expect(result.legacyHome).toBe(legacy);
      expect(result.migrated).toBe(false);
      expect(touchedLegacyPaths).toEqual([]);
      expect(cpSpy).not.toHaveBeenCalled();
      expect(readSpy).not.toHaveBeenCalled();
      expect(writeSpy).not.toHaveBeenCalled();
      expect(existsSpy).not.toHaveBeenCalledWith(expect.stringContaining(legacy));
      expect(mkdirSpy).not.toHaveBeenCalledWith(expect.stringContaining(legacy), expect.anything());
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
