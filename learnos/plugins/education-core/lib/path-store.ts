import { assertSafePathId } from "./education-ids.ts";
import { createFileEducationDataAccess } from "./education-data-access.ts";

export { assertSafePathId };

export function readLearningPath(dataDir: string, studentId: string, pathId: string) {
  return createFileEducationDataAccess(dataDir).readLearningPath(studentId, pathId);
}

export function writeLearningPath(dataDir: string, learningPath: Record<string, any>) {
  return createFileEducationDataAccess(dataDir).writeLearningPath(learningPath);
}
