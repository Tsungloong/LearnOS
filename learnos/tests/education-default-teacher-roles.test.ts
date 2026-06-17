import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  formatAgentPhonePromptGuidance,
  resolveAgentPhoneReflectionGuide,
} from "../lib/conversations/agent-phone-prompt.ts";

const ROOT = process.cwd();

function readText(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf-8");
}

function readJson(relativePath: string): any {
  return JSON.parse(readText(relativePath));
}

describe("education default teacher roles", () => {
  it("localizes the default yuan cards as teacher roles and renames kong to yuan", () => {
    const zh = readJson("desktop/src/locales/zh.json");
    const en = readJson("desktop/src/locales/en.json");
    const zhTw = readJson("desktop/src/locales/zh-TW.json");

    expect(zh.yuan.types.hanako).toMatchObject({
      name: "启发教师",
      label: "均衡引导，帮你建立知识结构",
      avatar: "Hanako.png",
    });
    expect(zh.yuan.types.butter).toMatchObject({
      name: "陪伴教师",
      label: "温柔共情，适合入门和卡住时",
      avatar: "Butter.png",
    });
    expect(zh.yuan.types.ming).toMatchObject({
      name: "严谨教师",
      label: "冷静拆解，适合难题和逻辑训练",
      avatar: "Ming.png",
    });
    expect(zh.yuan.types.kong).toMatchObject({
      name: "元",
      label: "模型原本的样子，不额外扮演教师",
      avatar: "Kong.png",
    });

    expect(en.yuan.types.hanako.name).toBe("Socratic Teacher");
    expect(en.yuan.types.butter.name).toBe("Companion Teacher");
    expect(en.yuan.types.ming.name).toBe("Rigorous Teacher");
    expect(en.yuan.types.kong.name).toBe("Yuan");

    expect(zhTw.yuan.types.hanako.name).toBe("啟發教師");
    expect(zhTw.yuan.types.butter.name).toBe("陪伴教師");
    expect(zhTw.yuan.types.ming.name).toBe("嚴謹教師");
    expect(zhTw.yuan.types.kong.name).toBe("元");
  });

  it("renders localized role names in the yuan selector instead of raw internal ids", () => {
    const selector = readText("desktop/src/react/settings/tabs/agent/YuanSelector.tsx");

    expect(selector).toContain("meta.name || key");
    expect(selector).toContain("kongMeta.name || '元'");
    expect(selector).not.toContain("\\u7A7A");
  });

  it("stores education teacher prompts in the bundled persona templates", () => {
    expect(readText("lib/ishiki-templates/hanako.md")).toContain("启发教师");
    expect(readText("lib/ishiki-templates/butter.md")).toContain("陪伴教师");
    expect(readText("lib/ishiki-templates/ming.md")).toContain("严谨教师");
    expect(readText("lib/ishiki-templates/en/hanako.md")).toContain("Socratic Teacher");
    expect(readText("lib/ishiki-templates/en/butter.md")).toContain("Companion Teacher");
    expect(readText("lib/ishiki-templates/en/ming.md")).toContain("Rigorous Teacher");

    for (const file of [
      "lib/ishiki-templates/hanako.md",
      "lib/ishiki-templates/butter.md",
      "lib/ishiki-templates/ming.md",
    ]) {
      const text = readText(file);
      expect(text).toContain("用户既是使用者，也是学习者");
      expect(text).toContain("不要把教育变成表单、打分或说教");
    }
  });

  it("documents yuan as the raw-model role and keeps packaging notes in sync", () => {
    expect(readText("lib/yuan/kong.md")).toContain("元表示模型原本的样子");
    expect(readText("lib/yuan/en/kong.md")).toContain("Yuan represents the model in its original form");
    expect(readText("lib/config.example.yaml")).toContain("hanako / butter / ming / kong");
    expect(readText("build/education-release-candidate.md")).toContain("Default assistant role cards are education-oriented");
  });

  it("keeps yuan raw in phone guidance without forcing reflection tags", () => {
    const agent = { config: { agent: { yuan: "kong" } } };

    expect(resolveAgentPhoneReflectionGuide({ agent })).toMatchObject({
      zhName: "元",
      enName: "Yuan",
      tag: null,
    });

    const guidance = formatAgentPhonePromptGuidance({
      agent,
      isZh: false,
      enConversationName: "channel",
    });

    expect(guidance).toContain("Yuan");
    expect(guidance).toContain("no additional reflection tag");
    expect(guidance).not.toContain("<null>");
  });
});
