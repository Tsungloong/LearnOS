import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../../../shared/safe-fs.ts";
import { assertSafeStudentId } from "./profile-store.ts";

function assertSafeAssessmentId(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
    throw new Error("assessmentId must be a safe path segment");
  }
  return id;
}

function assessmentsDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "assessments");
}

export function assessmentFile(dataDir: string, studentId: string, assessmentId: string) {
  return path.join(assessmentsDir(dataDir, studentId), `${assertSafeAssessmentId(assessmentId)}.json`);
}

export function writeAssessment(dataDir: string, assessment: Record<string, any>) {
  const studentId = assertSafeStudentId(String(assessment.studentId));
  const assessmentId = assertSafeAssessmentId(String(assessment.assessmentId));
  fs.mkdirSync(assessmentsDir(dataDir, studentId), { recursive: true });
  const next = {
    version: 1,
    current: assessment,
    snapshots: [
      { savedAt: new Date().toISOString(), assessment },
    ],
  };
  atomicWriteSync(assessmentFile(dataDir, studentId, assessmentId), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
