import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { appendEducationSidecarEvent, updateEducationSidecarState } from "../plugins/education-core/lib/sidecar-store.ts";
import { createFileEducationDataAccess } from "../plugins/education-core/lib/education-data-access.ts";
import registerEducationMemoryRoutes from "../plugins/education-core/routes/memory.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("education-core memory route", () => {
  it("returns temporary sidecar, education projection, and Hana facts.db memory without writing long-term memory", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-memory-route-"));
    try {
      const educationDataAccess = createFileEducationDataAccess(dataDir);
      educationDataAccess.writeProfile({
        studentId: "self",
        updatedAt: "2026-06-15T08:00:00.000Z",
        dimensions: [
          {
            key: "preferences",
            label: "Learning preferences",
            values: ["needs concrete examples"],
            evidence: ["asked for recursion visuals"],
          },
        ],
      });
      updateEducationSidecarState({ dataDir }, "self", {
        topic: "Recursion",
        memoryPolicy: "confirm_long_term",
        triggerSource: "test",
        triggerReasons: ["temporary observation only"],
      });
      appendEducationSidecarEvent({ dataDir }, "self", {
        type: "threshold_checked",
        triggerSource: "test",
        summary: "Student hesitated on recursive base cases",
        reasons: ["needs a smaller worked example"],
        threshold: { level: "observe", passed: false, testMode: false },
      });

      const memoryRead = vi.fn(async () => ({
        ok: true,
        agentId: "hana",
        sessionPath: "/agents/hana/sessions/current.jsonl",
        memory: { enabled: true, available: true, readOnly: true },
        recentFacts: [
          {
            id: 10,
            fact: "student is practicing recursive base cases",
            tags: ["education", "education.profile"],
            time: "2026-06-15T09:00:00.000Z",
            session_id: "/agents/hana/sessions/current.jsonl",
            created_at: "2026-06-15T09:00:01.000Z",
          },
        ],
      }));
      const ctx: any = {
        pluginId: "education-core",
        dataDir,
        educationDataAccess,
        bus: { request: memoryRead },
        log: { warn: vi.fn() },
      };
      const app = new Hono();
      registerEducationMemoryRoutes(app, ctx);

      const res = await app.request("http://plugin/memory?studentId=self&sessionPath=%2Fagents%2Fhana%2Fsessions%2Fcurrent.jsonl");
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data).toMatchObject({
        ok: true,
        studentId: "self",
        temporary: {
          sidecar: expect.objectContaining({
            memoryPolicy: "confirm_long_term",
            events: expect.arrayContaining([
              expect.objectContaining({ summary: "Student hesitated on recursive base cases" }),
            ]),
          }),
        },
        projection: {
          profile: expect.objectContaining({
            current: expect.objectContaining({
              studentId: "self",
              dimensions: expect.arrayContaining([
                expect.objectContaining({ key: "preferences" }),
              ]),
            }),
          }),
        },
        hana: {
          agentId: "hana",
          memory: { enabled: true, available: true, readOnly: true },
          recentFacts: [
            expect.objectContaining({
              fact: "student is practicing recursive base cases",
            }),
          ],
        },
      });
      expect(memoryRead).toHaveBeenCalledWith("agent:memory-read", {
        sessionPath: "/agents/hana/sessions/current.jsonl",
        studentId: "self",
        limit: 20,
        tags: expect.arrayContaining(["education", "education.profile"]),
      });
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
