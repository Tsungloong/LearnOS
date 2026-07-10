import {
  EDUCATION_ERROR_CODE,
  type EducationReflectionResponse,
} from "../../../shared/education-contract.ts";
import { assertSafeStudentId } from "../lib/education-ids.ts";
import { readReflectionView } from "../lib/education-read-model.ts";

function requireStudentId(c: any) {
  const studentId = c.req.query("studentId") || "self";
  try {
    return { studentId: assertSafeStudentId(studentId) };
  } catch {
    return { error: c.json({ error: EDUCATION_ERROR_CODE.INVALID_STUDENT_ID }, 400) };
  }
}

export default function registerEducationReflectionRoutes(app: any, ctx: any) {
  app.get("/reflection", (c: any) => {
    const parsed = requireStudentId(c);
    if (parsed.error) return parsed.error;

    const reflection = readReflectionView(ctx, parsed.studentId);
    const response = {
      ok: true,
      studentId: parsed.studentId,
      reflection,
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
      },
    } satisfies EducationReflectionResponse;
    return c.json(response);
  });
}
