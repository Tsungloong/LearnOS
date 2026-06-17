import { assertSafeStudentId } from "../lib/education-ids.ts";
import { readReflectionView } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch (error: any) {
    return { error: c.json({ error: error?.message || "invalid studentId" }, 400) };
  }
}

export default function registerEducationReflectionRoutes(app: any, ctx: any) {
  app.get("/reflection", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const reflection = readReflectionView(ctx, parsed.studentId);
    return c.json({
      ok: true,
      studentId: parsed.studentId,
      reflection,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
      },
    });
  });
}
