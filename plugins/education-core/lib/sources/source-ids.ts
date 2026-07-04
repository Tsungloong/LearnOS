import { randomBytes } from "node:crypto";

export function createSourceId() {
  return `src_${randomBytes(12).toString("hex")}`;
}

export function assertSafeSourceId(sourceId: string) {
  if (!/^src_[a-f0-9]{16,32}$/.test(sourceId)) {
    throw new Error("sourceId must be a safe source id");
  }
  return sourceId;
}
