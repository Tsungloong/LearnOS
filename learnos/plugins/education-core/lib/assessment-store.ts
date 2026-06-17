import { assertSafeAssessmentId } from "./education-ids.ts";
import { createFileEducationDataAccess } from "./education-data-access.ts";

export { assertSafeAssessmentId };

export function writeAssessment(dataDir: string, assessment: Record<string, any>) {
  return createFileEducationDataAccess(dataDir).writeAssessment(assessment);
}
