import { assertSafePackId } from "./education-ids.ts";
import { createFileEducationDataAccess } from "./education-data-access.ts";

export { assertSafePackId as safePackId };

export function writeResourcePack(dataDir: string, resourcePack: Record<string, any>) {
  return createFileEducationDataAccess(dataDir).writeResourcePack(resourcePack);
}

export function readResourcePack(dataDir: string, studentId: string, packId: string) {
  return createFileEducationDataAccess(dataDir).listResourcePackViews(studentId)
    .find((item) => item?.current?.packId === assertSafePackId(packId)) || null;
}

export function listResourcePacks(dataDir: string, studentId: string) {
  return createFileEducationDataAccess(dataDir).listResourcePackViews(studentId);
}
