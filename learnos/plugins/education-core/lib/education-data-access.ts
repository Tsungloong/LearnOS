import fs from "node:fs";
import path from "node:path";
import { atomicWriteSync } from "./atomic-write.ts";
import {
  assertSafeAssessmentId,
  assertSafePackId,
  assertSafePathId,
  assertSafeStudentId,
} from "./education-ids.ts";

export type EducationDataAccess = {
  readProfile: (studentId: string) => any;
  writeProfile: (profile: Record<string, any>) => any;
  listPathViews: (studentId: string) => any[];
  readLearningPath: (studentId: string, pathId: string) => any;
  writeLearningPath: (learningPath: Record<string, any>) => any;
  listAssessmentViews: (studentId: string) => any[];
  writeAssessment: (assessment: Record<string, any>) => any;
  listResourcePackViews: (studentId: string) => any[];
  writeResourcePack: (resourcePack: Record<string, any>) => any;
};

function studentDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId));
}

function profilePath(dataDir: string, studentId: string) {
  return path.join(studentDir(dataDir, studentId), "profile.json");
}

function pathsDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "paths");
}

function learningPathFile(dataDir: string, studentId: string, pathId: string) {
  return path.join(pathsDir(dataDir, studentId), `${assertSafePathId(pathId)}.json`);
}

function assessmentsDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "assessments");
}

function assessmentFile(dataDir: string, studentId: string, assessmentId: string) {
  return path.join(assessmentsDir(dataDir, studentId), `${assertSafeAssessmentId(assessmentId)}.json`);
}

function resourcesDir(dataDir: string, studentId: string) {
  return path.join(dataDir, "students", assertSafeStudentId(studentId), "resources");
}

function resourcePackFile(dataDir: string, studentId: string, packId: string) {
  return path.join(resourcesDir(dataDir, studentId), `${assertSafePackId(packId)}.json`);
}

function readJsonFile(filePath: string, fallback: any) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (err: any) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

function readJsonSnapshots(dirPath: string, sortKey: (item: any) => string) {
  if (!fs.existsSync(dirPath)) return [];
  return fs.readdirSync(dirPath)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dirPath, name), "utf-8")))
    .sort((left, right) => String(sortKey(right)).localeCompare(String(sortKey(left))));
}

function nextWrapper(existing: any, current: any, snapshotField: string) {
  return {
    version: 1,
    current,
    snapshots: [
      ...(Array.isArray(existing?.snapshots) ? existing.snapshots : []),
      { savedAt: new Date().toISOString(), [snapshotField]: current },
    ],
  };
}

export function createFileEducationDataAccess(dataDir: string): EducationDataAccess {
  return {
    readProfile(studentId: string) {
      return readJsonFile(profilePath(dataDir, studentId), { version: 1, current: null, snapshots: [] });
    },
    writeProfile(profile: Record<string, any>) {
      const studentId = assertSafeStudentId(String(profile.studentId));
      const dir = studentDir(dataDir, studentId);
      fs.mkdirSync(dir, { recursive: true });
      const next = nextWrapper(
        readJsonFile(profilePath(dataDir, studentId), { version: 1, current: null, snapshots: [] }),
        profile,
        "profile",
      );
      atomicWriteSync(profilePath(dataDir, studentId), `${JSON.stringify(next, null, 2)}\n`);
      return next;
    },
    listPathViews(studentId: string) {
      return readJsonSnapshots(
        pathsDir(dataDir, studentId),
        (item) => item?.current?.updatedAt || item?.snapshots?.at?.(-1)?.savedAt || "",
      );
    },
    readLearningPath(studentId: string, pathId: string) {
      return readJsonFile(learningPathFile(dataDir, studentId, pathId), null);
    },
    writeLearningPath(learningPath: Record<string, any>) {
      const studentId = assertSafeStudentId(String(learningPath.studentId));
      const pathId = assertSafePathId(String(learningPath.pathId));
      fs.mkdirSync(pathsDir(dataDir, studentId), { recursive: true });
      const next = nextWrapper(
        readJsonFile(learningPathFile(dataDir, studentId, pathId), null),
        learningPath,
        "path",
      );
      atomicWriteSync(learningPathFile(dataDir, studentId, pathId), `${JSON.stringify(next, null, 2)}\n`);
      return next;
    },
    listAssessmentViews(studentId: string) {
      return readJsonSnapshots(
        assessmentsDir(dataDir, studentId),
        (item) => item?.current?.createdAt || item?.snapshots?.at?.(-1)?.savedAt || "",
      );
    },
    writeAssessment(assessment: Record<string, any>) {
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
    },
    listResourcePackViews(studentId: string) {
      return readJsonSnapshots(
        resourcesDir(dataDir, studentId),
        (item) => item?.current?.updatedAt || item?.snapshots?.at?.(-1)?.savedAt || "",
      );
    },
    writeResourcePack(resourcePack: Record<string, any>) {
      const studentId = assertSafeStudentId(String(resourcePack.studentId));
      const packId = assertSafePackId(String(resourcePack.packId));
      fs.mkdirSync(resourcesDir(dataDir, studentId), { recursive: true });
      const next = nextWrapper(
        readJsonFile(resourcePackFile(dataDir, studentId, packId), null),
        resourcePack,
        "resourcePack",
      );
      atomicWriteSync(resourcePackFile(dataDir, studentId, packId), `${JSON.stringify(next, null, 2)}\n`);
      return next;
    },
  };
}

export function getEducationDataAccess(ctx: any): EducationDataAccess {
  if (ctx?.educationDataAccess) return ctx.educationDataAccess;
  if (typeof ctx?.dataDir !== "string" || !ctx.dataDir) {
    throw new Error("education data access requires ctx.educationDataAccess or ctx.dataDir");
  }
  return createFileEducationDataAccess(ctx.dataDir);
}

export function maybeGetEducationDataAccess(ctx: any): EducationDataAccess | null {
  if (ctx?.educationDataAccess) return ctx.educationDataAccess;
  if (typeof ctx?.dataDir === "string" && ctx.dataDir) {
    return createFileEducationDataAccess(ctx.dataDir);
  }
  return null;
}
