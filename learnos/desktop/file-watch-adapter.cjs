const path = require("path");
const chokidar = require("chokidar");
const { normalizeFileWatchPath } = require("./file-watch-path.cjs");

function createStableFileWatcher(filePath, options = {}, onChange) {
  if (typeof onChange !== "function") {
    throw new Error("createStableFileWatcher: onChange function required");
  }

  const targetPath = path.resolve(filePath);
  const targetKey = normalizeFileWatchPath(targetPath);
  const parentDir = path.dirname(targetPath);
  const watcher = chokidar.watch(parentDir, {
    ...options,
    ignoreInitial: true,
    atomic: true,
    awaitWriteFinish: false,
    ignorePermissionErrors: true,
    depth: 0,
  });

  watcher.on("all", (eventType, changedPath) => {
    if (!changedPath) return;
    if (normalizeFileWatchPath(changedPath) !== targetKey) return;
    onChange(eventType, targetPath);
  });

  watcher.on("raw", (_eventType, rawPath, details = {}) => {
    if (!rawPath) return;
    const rawText = String(rawPath);
    if (path.basename(rawText) !== path.basename(targetPath)) return;
    const rawResolved = path.isAbsolute(rawText)
      ? path.resolve(rawText)
      : path.resolve(String(details.watchedPath || parentDir), rawText);
    if (normalizeFileWatchPath(rawResolved) !== targetKey) return;
    onChange("change", targetPath);
  });

  return watcher;
}

module.exports = {
  createStableFileWatcher,
  normalizeFileWatchPath,
};
