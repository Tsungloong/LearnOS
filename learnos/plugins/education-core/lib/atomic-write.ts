import fs from "node:fs";

export function atomicWriteSync(filePath: string, content: string) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, content, "utf-8");
  fs.renameSync(tmpPath, filePath);
}
