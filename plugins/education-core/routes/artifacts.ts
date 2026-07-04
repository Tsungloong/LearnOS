import { assertSafeStudentId } from "../lib/education-ids.ts";
import {
  createArtifact,
  deleteArtifact,
  listArtifacts,
} from "../lib/artifacts/artifact-store.ts";

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function requireStudentId(c: any, value: unknown) {
  try {
    return { ok: true as const, studentId: assertSafeStudentId(compact(value, "self")) };
  } catch (error: any) {
    return { ok: false as const, error: c.json({ ok: false, error: error?.message || "invalid studentId" }, 400) };
  }
}

function errorResponse(c: any, error: any) {
  const status = error?.status === 422 ? 422 : 400;
  return c.json({ ok: false, error: error?.message || "invalid artifact request" }, status);
}

export default function registerEducationArtifactsRoutes(app: any, ctx: any) {
  app.get("/artifacts", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    return c.json({
      ok: true,
      studentId: parsed.studentId,
      items: listArtifacts(ctx, parsed.studentId),
    });
  });

  app.post("/artifacts", async (c: any) => {
    const body = await readBody(c);
    try {
      const artifact = createArtifact(ctx, body as any);
      return c.json({ ok: true, studentId: artifact.studentId, artifact });
    } catch (error: any) {
      return errorResponse(c, error);
    }
  });

  app.delete("/artifacts/:artifactId", (c: any) => {
    const parsed = requireStudentId(c, c.req.query("studentId"));
    if (!parsed.ok) return parsed.error;
    try {
      const artifactId = c.req.param("artifactId");
      return c.json({
        ok: true,
        studentId: parsed.studentId,
        artifactId,
        deleted: deleteArtifact(ctx, parsed.studentId, artifactId),
      });
    } catch (error: any) {
      return c.json({ ok: false, error: error?.message || "invalid artifactId" }, 400);
    }
  });
}
