import { assertSafeStudentId } from "../lib/education-ids.ts";
import { listAssessmentViews, listResourcePackViews } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch (error: any) {
    return { error: c.json({ error: error?.message || "invalid studentId" }, 400) };
  }
}

export default function registerEducationAssessmentRoutes(app: any, ctx: any) {
  app.get("/assessments", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const items = listAssessmentViews(ctx, parsed.studentId);
    const resourcePacks = listResourcePackViews(ctx, parsed.studentId);
    return c.json({
      studentId: parsed.studentId,
      items,
      resourcePacks,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
        count: items.length,
        resourcePackCount: resourcePacks.length,
        quality: (items as any).quality,
        resourcePackQuality: (resourcePacks as any).quality,
      },
    });
  });
}
