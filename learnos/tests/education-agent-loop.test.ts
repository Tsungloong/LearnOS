import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PluginManager } from "../core/plugin-manager.ts";
import { SESSION_NEXT_TURN_CONTEXT_CONSUMED } from "../shared/session-turn-context-events.ts";

async function makeBus() {
  const { EventBus } = await import("../hub/event-bus.ts");
  return new EventBus();
}

async function jsonRequest(routeApp: any, pathname: string, init: RequestInit = {}) {
  const res = await routeApp.request(new Request(`http://plugin${pathname}`, init));
  expect(res.status).toBe(200);
  return res.json();
}

describe("education agent loop", () => {
  it("connects one learning signal to profile, path, assessment, resource suggestion, reflection, and one-shot dialogue strategy", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hana-education-agent-loop-"));
    const bus = await makeBus();
    const nextTurnContextRequests: any[] = [];
    const sessionPath = "/sessions/education-demo.jsonl";

    bus.handle("agent:memory-write", async () => ({ ok: true, factsAdded: 1, pinsAdded: 0 }));
    bus.handle("session:set-next-turn-context", async (payload) => {
      nextTurnContextRequests.push(payload);
      return { ok: true, registered: true, sessionPath: payload.sessionPath };
    });

    const pm = new PluginManager({
      pluginsDirs: [path.resolve("plugins")],
      dataDir,
      bus,
      runtimeContext: {
        serverId: "server_education_agent_loop",
        serverNodeId: "node_education_agent_loop",
        userId: "user_education_agent_loop",
        studioId: "studio_education_agent_loop",
        connectionKind: "local",
        credentialKind: "loopback_token",
      },
    } as any);

    try {
      pm.scan();
      await pm.loadAll();

      const routeApp = pm.getRouteApp("education-core");
      expect(routeApp).toBeTruthy();

      const bootstrap = await jsonRequest(routeApp, "/actions/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          learningSignal: [
            "我是计算机专业学生，正在自学 TypeScript 泛型。",
            "我能写简单函数，但遇到 T extends keyof U 时经常把约束关系和赋值关系混在一起。",
            "希望系统地判断薄弱点，再给我下一步自学动作。",
          ].join("\n"),
          courseGoal: "TypeScript 泛型约束入门",
          topic: "TypeScript 泛型约束",
          evidence: [{
            topic: "TypeScript 泛型约束",
            score: 0.35,
            maxScore: 1,
            errorPattern: "把 extends 约束误解成运行时赋值关系",
          }],
          resourceTitle: "TypeScript 泛型约束学习建议",
          resourceGateMode: "strict_review",
          thinkingIntensity: "deep",
          memoryPolicy: "profile_projection",
          suggestedTeacher: "衡",
          sessionPath,
          requestedArtifacts: [
            "lesson_doc",
            "concept_map",
            "exercise_set",
            "reading_list",
            "coding_case",
          ],
        }),
      });

      expect(bootstrap).toMatchObject({
        ok: true,
        studentId: "self",
        results: {
          profile: { status: "profile_analyzed" },
          path: { status: "path_planned" },
          assessment: { status: "learning_assessed" },
          resourcePack: {
            status: "resource_pack_orchestrated",
            resourcePack: {
              studentId: "self",
              title: "TypeScript 泛型约束学习建议",
            },
          },
        },
        sidecar: {
          resourceGateMode: "strict_review",
          thinkingIntensity: "deep",
          memoryPolicy: "profile_projection",
          suggestedTeacher: "衡",
        },
      });

      const subtasks = bootstrap.results.resourcePack.plan.subtasks.map((subtask: any) => subtask.kind);
      expect(subtasks).toEqual(expect.arrayContaining([
        "lesson_doc",
        "concept_map",
        "exercise_set",
        "reading_list",
        "coding_case",
      ]));

      const profile = await jsonRequest(routeApp, "/profile?studentId=self");
      expect(profile.profile.current.dimensions.length).toBeGreaterThanOrEqual(6);

      const paths = await jsonRequest(routeApp, "/paths?studentId=self");
      expect(paths.items.length).toBeGreaterThanOrEqual(1);

      const assessments = await jsonRequest(routeApp, "/assessments?studentId=self");
      expect(assessments.items.length).toBeGreaterThanOrEqual(1);
      expect(assessments.resourcePacks.length).toBeGreaterThanOrEqual(1);

      const reflection = await jsonRequest(routeApp, "/reflection?studentId=self");
      expect(reflection.reflection).toMatchObject({
        studentId: "self",
        bubble: {
          stance: "third_person",
          tone: "warm_rational",
        },
        boundary: {
          memoryPolicy: "profile_projection",
          resourceGateMode: "strict_review",
          nextTurnAffects: "none",
        },
      });
      expect(reflection.reflection.abilities).toHaveLength(6);
      expect(reflection.reflection.meta.sourceCounts).toMatchObject({
        profileDimensions: expect.any(Number),
        paths: expect.any(Number),
        assessments: expect.any(Number),
        resourcePacks: expect.any(Number),
        events: expect.any(Number),
      });
      expect(reflection.reflection.reasonChain.map((item: any) => item.label)).toEqual(expect.arrayContaining([
        "资源机关",
        "对话介入",
      ]));

      const accepted = await jsonRequest(routeApp, "/sidecar/suggestion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          action: "accept",
          learningSignal: "I am still confused by TypeScript generic extends constraints and want the next response to focus on that weak point.",
          topic: "TypeScript 泛型约束",
          goal: "先澄清 extends 约束的边界，再做一组小练习",
          resourceGateMode: "strict_review",
          thinkingIntensity: "deep",
          memoryPolicy: "profile_projection",
          suggestedTeacher: "衡",
          sessionPath,
        }),
      });

      expect(accepted.nextTurn).toMatchObject({ registered: true, sessionPath });
      expect(accepted.strategy).toMatchObject({
        status: "active",
        teacher: "衡",
        topic: "TypeScript 泛型约束",
      });
      expect(nextTurnContextRequests).toHaveLength(1);
      expect(nextTurnContextRequests[0]).toMatchObject({
        sessionPath,
        ownerPluginId: "education-core",
        kind: "education-sidecar-strategy",
        context: {
          beforeUser: {
            label: "education-sidecar",
            text: expect.stringContaining("教育"),
          },
          metadata: {
            pluginId: "education-core",
            kind: "education-sidecar-strategy",
            studentId: "self",
            strategyId: accepted.strategy.id,
          },
        },
      });

      const activeReflection = await jsonRequest(routeApp, "/reflection?studentId=self");
      expect(activeReflection.reflection.boundary.nextTurnAffects).toBe("accepted_once");

      bus.emit({
        type: SESSION_NEXT_TURN_CONTEXT_CONSUMED,
        ownerPluginId: "education-core",
        kind: "education-sidecar-strategy",
        metadata: {
          pluginId: "education-core",
          kind: "education-sidecar-strategy",
          studentId: "self",
          strategyId: accepted.strategy.id,
        },
      }, sessionPath);

      const consumed = await jsonRequest(routeApp, "/sidecar/strategy?studentId=self");
      expect(consumed.strategy).toMatchObject({
        id: accepted.strategy.id,
        status: "consumed",
      });
      expect(consumed.state.events).toEqual(expect.arrayContaining([
        expect.objectContaining({
          type: "strategy_consumed",
          triggerSource: "next_turn_context_consumed",
        }),
      ]));
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
