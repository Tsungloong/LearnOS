import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "../../../shared/safe-fs.ts";

export function assertSafeStudentId(studentId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(studentId)) {
    throw new Error("studentId must be a safe path segment");
  }
  return studentId;
}

function studentDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId));
}

export function profilePath(dataDir: string, studentId: string) {
  return path.join(studentDir(dataDir, studentId), "profile.json");
}

export function readStudentProfile(dataDir: string, studentId: string) {
  try {
    return JSON.parse(fs.readFileSync(profilePath(dataDir, studentId), "utf-8"));
  } catch (err: any) {
    if (err.code === "ENOENT") return { version: 1, current: null, snapshots: [] };
    throw err;
  }
}

export function writeStudentProfile(dataDir: string, profile: Record<string, any>) {
  const dir = studentDir(dataDir, String(profile.studentId));
  fs.mkdirSync(dir, { recursive: true });
  const existing = readStudentProfile(dataDir, String(profile.studentId));
  const next = {
    version: 1,
    current: profile,
    snapshots: [
      ...(Array.isArray(existing.snapshots) ? existing.snapshots : []),
      { savedAt: new Date().toISOString(), profile },
    ],
  };
  atomicWriteSync(profilePath(dataDir, String(profile.studentId)), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
