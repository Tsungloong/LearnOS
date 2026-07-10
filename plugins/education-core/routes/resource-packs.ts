import {
  EDUCATION_ERROR_CODE,
  type EducationItemsResponse,
} from "../../../shared/education-contract.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { listResourcePackViews } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch {
    return { error: c.json({ error: EDUCATION_ERROR_CODE.INVALID_STUDENT_ID }, 400) };
  }
}

export default function registerEducationResourcePackRoutes(app: any, ctx: any) {
  app.get("/resource-packs", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const items = listResourcePackViews(ctx, parsed.studentId);
    const response = {
      studentId: parsed.studentId,
      items,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
        count: items.length,
        quality: (items as any).quality,
      },
    } satisfies EducationItemsResponse;
    return c.json(response);
  });
}
