import { assertSafeStudentId } from "../lib/education-ids.ts";
import { listPathViews } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch (error: any) {
    return { error: c.json({ error: error?.message || "invalid studentId" }, 400) };
  }
}

export default function registerEducationPathRoutes(app: any, ctx: any) {
  app.get("/paths", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const items = listPathViews(ctx, parsed.studentId);
    return c.json({
      studentId: parsed.studentId,
      items,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
        count: items.length,
        quality: (items as any).quality,
      },
    });
  });
}
