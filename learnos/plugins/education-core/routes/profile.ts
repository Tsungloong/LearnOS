import { assertSafeStudentId } from "../lib/education-ids.ts";
import { readProfileView } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch (error: any) {
    return { error: c.json({ error: error?.message || "invalid studentId" }, 400) };
  }
}

export default function registerEducationProfileRoutes(app: any, ctx: any) {
  app.get("/profile", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const profile = readProfileView(ctx, parsed.studentId);
    return c.json({
      studentId: parsed.studentId,
      profile,
      links: {
        page: "/page",
        paths: `/paths?studentId=${parsed.studentId}`,
        assessments: `/assessments?studentId=${parsed.studentId}`,
      },
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
      },
    });
  });
}
