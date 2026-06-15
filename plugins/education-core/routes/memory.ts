import { assertSafeStudentId } from "../lib/education-ids.ts";
import {
  listAssessmentViews,
  listPathViews,
  listResourcePackViews,
  readProfileView,
} from "../lib/education-read-model.ts";
import { readEducationSidecarState } from "../lib/sidecar-store.ts";

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch (error: any) {
    return { error: c.json({ error: error?.message || "invalid studentId" }, 400) };
  }
}

function requestSessionPath(c: any) {
  try {
    const bound = compact(c.get?.("sessionPath"));
    if (bound) return bound;
  } catch {}
  try {
    const requestContext = c.get?.("pluginRequestContext");
    const bound = compact(requestContext?.sessionPath);
    if (bound) return bound;
  } catch {}
  return compact(c.req.query("sessionPath"));
}

function memoryLimit(c: any) {
  const numeric = Number(c.req.query("limit"));
  if (!Number.isFinite(numeric) || numeric <= 0) return 20;
  return Math.max(1, Math.min(Math.floor(numeric), 100));
}

function projectionView(ctx: any, studentId: string) {
  const profile = readProfileView(ctx, studentId);
  const paths = listPathViews(ctx, studentId);
  const assessments = listAssessmentViews(ctx, studentId);
  const resourcePacks = listResourcePackViews(ctx, studentId);
  return {
    profile,
    paths,
    assessments,
    resourcePacks,
    counts: {
      paths: paths.length,
      assessments: assessments.length,
      resourcePacks: resourcePacks.length,
      profileDimensions: Array.isArray(profile?.current?.dimensions)
        ? profile.current.dimensions.length
        : 0,
    },
  };
}

async function hanaFactsView(ctx: any, sessionPath: string, studentId: string, limit: number) {
  if (!sessionPath) {
    return {
      memory: { enabled: false, available: false, readOnly: true },
      recentFacts: [],
      reason: "sessionPath_unavailable",
    };
  }
  if (typeof ctx?.bus?.request !== "function") {
    return {
      sessionPath,
      memory: { enabled: false, available: false, readOnly: true },
      recentFacts: [],
      reason: "bus_unavailable",
    };
  }
  try {
    return await ctx.bus.request("agent:memory-read", {
      sessionPath,
      studentId,
      limit,
      tags: ["education", "education.profile"],
    });
  } catch (error: any) {
    ctx.log?.warn?.(`education memory read failed: ${error?.message || error}`);
    return {
      sessionPath,
      memory: { enabled: false, available: false, readOnly: true },
      recentFacts: [],
      reason: error?.message || "memory_read_failed",
    };
  }
}

export default function registerEducationMemoryRoutes(app: any, ctx: any) {
  app.get("/memory", async (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;
    const studentId = parsed.studentId;
    const sessionPath = requestSessionPath(c);
    const limit = memoryLimit(c);
    const sidecar = readEducationSidecarState(ctx, studentId);
    const projection = projectionView(ctx, studentId);
    const hana = await hanaFactsView(ctx, sessionPath, studentId, limit);

    return c.json({
      ok: true,
      studentId,
      temporary: {
        sidecar,
        source: "education-sidecar",
      },
      projection,
      hana,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
        readOnly: true,
        writesLongTermMemory: false,
      },
    });
  });
}
