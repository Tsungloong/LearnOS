import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFileEducationDataAccess } from "../plugins/education-core/lib/education-data-access.ts";
import registerEducationSessionSyncRoutes from "../plugins/education-core/routes/session-sync.ts";

describe("education session sync route", () => {
  it("uses model semantic evaluation instead of keyword-only matching", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-session-sync-"));
    try {
      const educationDataAccess = createFileEducationDataAccess(dataDir);
      const sampleText = vi.fn(async (_payload?: any) => ({
        text: JSON.stringify({
          is_learning_context: true,
          confidence: 0.86,
          topic: "\u8bc1\u660e\u9898\u601d\u8def",
          profile_delta: {
            subjects: ["\u79bb\u6563\u6570\u5b66"],
            weaknesses: ["\u4ece\u4f8b\u5b50\u8fc7\u6e21\u5230\u4e00\u822c\u8bc1\u660e\u65f6\u5bb9\u6613\u65ad\u7ebf"],
            error_patterns: ["\u5bb9\u6613\u628a\u5c40\u90e8\u4f8b\u5b50\u5f53\u6210\u5b8c\u6574\u8bc1\u660e"],
            cognitive_style: ["\u9700\u8981\u5148\u627e\u4e0d\u53d8\u91cf\u518d\u5199\u63a8\u7406\u94fe"],
          },
          evidence: ["\u7528\u6237\u8bf4\u4e00\u5230\u4ece\u5c0f\u4f8b\u5b50\u8df3\u5230\u901a\u7528\u8bf4\u6cd5\u5c31\u4e22\u7ebf\u3002"],
          recommended_next_step: "\u5148\u6807\u51fa\u4e0d\u53d8\u91cf\uff0c\u518d\u5199\u4e09\u6b65\u8bc1\u660e\u9aa8\u67b6\u3002",
          resource_gate: "do_not_push",
        }),
      }));
      const ctx: any = {
        pluginId: "education-core",
        dataDir,
        educationDataAccess,
        bus: {
          request: vi.fn((type, payload) => {
            if (type === "session:history") {
              return Promise.resolve({
                messages: [{
                  role: "user",
                  content: "\u4e00\u5230\u4ece\u5c0f\u4f8b\u5b50\u8df3\u5230\u901a\u7528\u8bf4\u6cd5\uff0c\u6211\u5c31\u5f88\u5bb9\u6613\u4e22\u7ebf\u3002",
                }],
              });
            }
            if (type === "model:sample-text") return sampleText(payload);
            return null;
          }),
          emit: vi.fn(),
        },
      };
      const app = new Hono();
      registerEducationSessionSyncRoutes(app, ctx);

      const res = await app.request("http://plugin/session-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "semantic",
          sessionPath: "/agents/hanako/sessions/current.jsonl",
        }),
      });
      const data = await res.json();
      const profile = educationDataAccess.readProfile("semantic").current;
      const weaknesses = profile.dimensions.find((item: any) => item.key === "weaknesses");

      expect(res.status).toBe(200);
      expect(data.synced).toBe(true);
      expect(sampleText).toHaveBeenCalledOnce();
      expect(weaknesses.values).toContain("\u4ece\u4f8b\u5b50\u8fc7\u6e21\u5230\u4e00\u822c\u8bc1\u660e\u65f6\u5bb9\u6613\u65ad\u7ebf");
      expect(data.state.events[0].reasons.join("\n")).toContain("\u672c\u8f6e\u77ed\u677f");
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("does not persist a profile when the model judges the conversation as non-learning", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-session-sync-"));
    try {
      const educationDataAccess = createFileEducationDataAccess(dataDir);
      const ctx: any = {
        pluginId: "education-core",
        dataDir,
        educationDataAccess,
        bus: {
          request: vi.fn((type) => {
            if (type === "session:history") {
              return Promise.resolve({
                messages: [{ role: "user", content: "\u665a\u4e0a\u60f3\u5403\u70b9\u6e05\u6de1\u7684\uff0c\u4e0d\u60f3\u505a\u996d\u3002" }],
              });
            }
            if (type === "model:sample-text") {
              return Promise.resolve({
                text: JSON.stringify({
                  is_learning_context: false,
                  confidence: 0.91,
                  topic: "",
                  profile_delta: {},
                  evidence: [],
                  recommended_next_step: "",
                  resource_gate: "do_not_push",
                }),
              });
            }
            return null;
          }),
        },
      };
      const app = new Hono();
      registerEducationSessionSyncRoutes(app, ctx);

      const res = await app.request("http://plugin/session-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "casual",
          sessionPath: "/agents/hanako/sessions/current.jsonl",
        }),
      });
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.synced).toBe(false);
      expect(data.reason).toBe("semantic_not_learning_context");
      expect(educationDataAccess.readProfile("casual").current).toBeNull();
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("syncs a real learning conversation into the persistent education profile", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-session-sync-"));
    try {
      const educationDataAccess = createFileEducationDataAccess(dataDir);
      const history = vi.fn(async (_payload?: any) => ({
        messages: [
          {
            role: "user",
            content: "我现在自学 TypeScript 泛型，T extends keyof U 总是卡住，想知道薄弱点在哪里。",
          },
          {
            role: "assistant",
            content: "你的薄弱点更像是类型空间和值空间的边界不清。",
          },
        ],
      }));
      const ctx: any = {
        pluginId: "education-core",
        dataDir,
        educationDataAccess,
        bus: {
          request: vi.fn((type, payload) => {
            if (type === "session:history") return history(payload);
            return null;
          }),
          emit: vi.fn(),
        },
      };
      const app = new Hono();
      registerEducationSessionSyncRoutes(app, ctx);

      const res = await app.request("http://plugin/session-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          sessionPath: "/agents/hanako/sessions/current.jsonl",
        }),
      });
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data).toMatchObject({
        ok: true,
        synced: true,
        studentId: "self",
        userMessageCount: 1,
      });
      expect(educationDataAccess.readProfile("self").current.dimensions.length).toBeGreaterThanOrEqual(6);
      expect(data.state.events[0]).toMatchObject({
        type: "observation_created",
        triggerSource: "session_sync",
      });
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("does not write profile data for ordinary chat without a learning signal", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-session-sync-"));
    try {
      const educationDataAccess = createFileEducationDataAccess(dataDir);
      const ctx: any = {
        pluginId: "education-core",
        dataDir,
        educationDataAccess,
        bus: {
          request: vi.fn(async () => ({
            messages: [{ role: "user", content: "今天窗口有点卡。" }],
          })),
        },
      };
      const app = new Hono();
      registerEducationSessionSyncRoutes(app, ctx);

      const res = await app.request("http://plugin/session-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          sessionPath: "/agents/hanako/sessions/current.jsonl",
        }),
      });
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.synced).toBe(false);
      expect(educationDataAccess.readProfile("self").current).toBeNull();
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
