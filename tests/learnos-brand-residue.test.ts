import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(".");
const USER_VISIBLE_FILES = [
  "cli/entry.ts",
  "cli/chat.ts",
  "cli/server-runner.ts",
  "cli/args.ts",
  "server/index.ts",
  "server/cli.ts",
  "server/routes/chat.ts",
  "server/routes/mobile-workbench.ts",
  "lib/debug-log.ts",
  "lib/llm/provider-client.ts",
  "lib/tools/web-fetch.ts",
  "lib/tools/install-skill.ts",
  "lib/skills/skill-package-installer.ts",
  "lib/tools/update-settings-tool.ts",
  "lib/approval-gateway.ts",
  "core/llm-client.ts",
  "core/vision-bridge.ts",
  "core/agent.ts",
  "package.json",
];

const BANNED_BRAND_TERMS = [
  "HanaAgent",
  "OpenHanako",
  "HanaAgentBot",
];

const PROTOCOL_ALLOWLIST = [
  "HANA_HOME",
  "HANA_TOKEN",
  "hana_session",
  "X-Hana-*",
  "X-Hana-Token",
  "X-Hana-Auth",
  "X-Hana-Session",
  "hana-background-result",
  "hana-deferred-result",
  "resolveCliHanaHome",
  "HanaCliClient",
  "HanaEngine",
  "resolveHanakoHome",
  "resolveHanaPiAgentDir",
  "resolveHanaPiProjectDir",
  "resolveHanaPiRoot",
  "withHanaPiSdkEnv",
  "ensureHanaPiSdkDirs",
];

const FILE_ALLOWLIST = new Set([
  "tests/learnos-brand-residue.test.ts",
]);

function rel(filePath: string) {
  return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

describe("LearnOS brand residue", () => {
  it("keeps L1 user-visible files free of legacy public brand terms", () => {
    const violations: string[] = [];
    for (const filePath of USER_VISIBLE_FILES.map((file) => path.join(ROOT, file)).filter(fs.existsSync)) {
      const relative = rel(filePath);
      if (FILE_ALLOWLIST.has(relative)) continue;
      const text = fs.readFileSync(filePath, "utf-8");
      for (const term of BANNED_BRAND_TERMS) {
        if (text.includes(term)) {
          violations.push(`${relative}: ${term}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("documents protocol compatibility tokens that remain allowed", () => {
    expect(PROTOCOL_ALLOWLIST).toEqual([
      "HANA_HOME",
      "HANA_TOKEN",
      "hana_session",
      "X-Hana-*",
      "X-Hana-Token",
      "X-Hana-Auth",
      "X-Hana-Session",
      "hana-background-result",
      "hana-deferred-result",
      "resolveCliHanaHome",
      "HanaCliClient",
      "HanaEngine",
      "resolveHanakoHome",
      "resolveHanaPiAgentDir",
      "resolveHanaPiProjectDir",
      "resolveHanaPiRoot",
      "withHanaPiSdkEnv",
      "ensureHanaPiSdkDirs",
    ]);
  });
});
