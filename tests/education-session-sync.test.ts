import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFileEducationDataAccess } from "../plugins/education-core/lib/education-data-access.ts";
import registerEducationSessionSyncRoutes from "../plugins/education-core/routes/session-sync.ts";

describe("education session sync route", () => {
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
