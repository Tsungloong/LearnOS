import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../../../shared/safe-fs.ts";
import { assertSafeStudentId } from "./profile-store.ts";

export function assertSafePathId(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
    throw new Error("pathId must be a safe path segment");
  }
  return id;
}

function pathsDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "paths");
}

export function learningPathFile(dataDir: string, studentId: string, pathId: string) {
  return path.join(pathsDir(dataDir, studentId), `${assertSafePathId(pathId)}.json`);
}

export function readLearningPath(dataDir: string, studentId: string, pathId: string) {
  try {
    return JSON.parse(fs.readFileSync(learningPathFile(dataDir, studentId, pathId), "utf-8"));
  } catch (err: any) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

export function writeLearningPath(dataDir: string, learningPath: Record<string, any>) {
  const studentId = assertSafeStudentId(String(learningPath.studentId));
  const pathId = assertSafePathId(String(learningPath.pathId));
  fs.mkdirSync(pathsDir(dataDir, studentId), { recursive: true });
  const existing = readLearningPath(dataDir, studentId, pathId);
  const next = {
    version: 1,
    current: learningPath,
    snapshots: [
      ...(Array.isArray(existing?.snapshots) ? existing.snapshots : []),
      { savedAt: new Date().toISOString(), path: learningPath },
    ],
  };
  atomicWriteSync(learningPathFile(dataDir, studentId, pathId), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
