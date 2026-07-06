import { afterEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { LearnOSCliClient } from "../cli/client.ts";
import { LearnOSEngine } from "../core/engine.ts";
import { HanaCliClient } from "../cli/client.ts";
import { HanaEngine } from "../core/engine.ts";
import { readLocalServerInfo, resolveCliHanaHome, resolveConnection } from "../cli/local-server.ts";

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "hana-cli-server-"));
}

describe("CLI local server discovery", () => {
  let tmpDir = null;

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  it("reports a missing server-info file explicitly", () => {
    tmpDir = makeTmpDir();
    const result = readLocalServerInfo({ hanaHome: tmpDir });

    expect(result).toMatchObject({
      ok: false,
      reason: "missing_server_info",
    });
  });

  it("builds a loopback connection from server-info", () => {
    tmpDir = makeTmpDir();
    fs.writeFileSync(path.join(tmpDir, "server-info.json"), JSON.stringify({
      pid: process.pid,
      port: 14500,
      token: "hana_token",
      version: "1.2.3",
    }), "utf-8");

    expect(resolveConnection({ hanaHome: tmpDir })).toMatchObject({
      ok: true,
      baseUrl: "http://127.0.0.1:14500",
      token: "hana_token",
      source: "server-info",
      queryTokenAllowed: true,
    });
  });

  it("uses explicit URL without allowing query-token transport by default", () => {
    expect(resolveConnection({ url: "http://example.com/", token: "device" })).toMatchObject({
      ok: true,
      baseUrl: "http://example.com",
      token: "device",
      source: "explicit",
      queryTokenAllowed: false,
    });
  });

  it("prefers LEARNOS_HOME while preserving HANA_HOME fallback", () => {
    const learnosHome = path.join(os.tmpdir(), "learnos-home-priority");
    const hanaHome = path.join(os.tmpdir(), "hana-home-fallback");

    expect(resolveCliHanaHome({ LEARNOS_HOME: learnosHome, HANA_HOME: hanaHome })).toBe(path.resolve(learnosHome));
    expect(resolveCliHanaHome({ HANA_HOME: hanaHome })).toBe(path.resolve(hanaHome));
  });

  it("exports LearnOS compatibility aliases for CLI client and engine", () => {
    expect(LearnOSCliClient).toBe(HanaCliClient);
    expect(LearnOSEngine).toBe(HanaEngine);
  });
});
