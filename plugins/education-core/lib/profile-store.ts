import { assertSafeStudentId } from "./education-ids.ts";
import { createFileEducationDataAccess } from "./education-data-access.ts";

export { assertSafeStudentId };

export function readStudentProfile(dataDir: string, studentId: string) {
  return createFileEducationDataAccess(dataDir).readProfile(studentId);
}

export function writeStudentProfile(dataDir: string, profile: Record<string, any>) {
  return createFileEducationDataAccess(dataDir).writeProfile(profile);
}
