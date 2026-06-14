import { getEducationDataAccess } from "./education-data-access.ts";

// Phase 1 stays file-backed through the default access adapter. When a unified
// database/content layer lands, replace the data-access implementation instead
// of rewriting routes or plugin page code.

export function readProfileView(ctx: any, studentId: string) {
  return getEducationDataAccess(ctx).readProfile(studentId);
}

export function listPathViews(ctx: any, studentId: string) {
  return getEducationDataAccess(ctx).listPathViews(studentId);
}

export function listAssessmentViews(ctx: any, studentId: string) {
  return getEducationDataAccess(ctx).listAssessmentViews(studentId);
}

export function listResourcePackViews(ctx: any, studentId: string) {
  return getEducationDataAccess(ctx).listResourcePackViews(studentId);
}
