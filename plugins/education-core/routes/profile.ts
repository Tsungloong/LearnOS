import {
  EDUCATION_ERROR_CODE,
  type EducationProfileResponse,
} from "../../../shared/education-contract.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { readProfileView } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch {
    return { error: c.json({ error: EDUCATION_ERROR_CODE.INVALID_STUDENT_ID }, 400) };
  }
}

export default function registerEducationProfileRoutes(app: any, ctx: any) {
  app.get("/profile", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const profile = readProfileView(ctx, parsed.studentId);
    const response = {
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
    } satisfies EducationProfileResponse;
    return c.json(response);
  });
}
