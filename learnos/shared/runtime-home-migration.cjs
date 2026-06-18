const fs = require("fs");
const path = require("path");
const {
  resolveHanakoHome,
  resolveLearnOSHome,
} = require("./hana-runtime-paths.cjs");

const DEFAULT_COPY_DIRS = [
  "agents",
  "user",
  "channels",
  "skills",
  "plugins",
  "plugins-dev",
  "plugin-data",
  "session-files",
  "memory",
];

function copyDirIfPresent(sourceRoot, targetRoot, name) {
  const source = path.join(sourceRoot, name);
  const target = path.join(targetRoot, name);
  if (!fs.existsSync(source) || fs.existsSync(target)) return false;
  fs.cpSync(source, target, { recursive: true });
  return true;
}

function prepareLearnOSHome({
  input,
  homeDir,
  env = process.env,
  importLegacy = env.LEARNOS_IMPORT_HANA_HOME === "1",
  copyDirs = DEFAULT_COPY_DIRS,
} = {}) {
  const learnosHome = resolveLearnOSHome(input, homeDir, env);
  const legacyHome = resolveHanakoHome(env.HANA_HOME, homeDir);
  const markerPath = path.join(learnosHome, "migrations", "hana-home-import.json");

  fs.mkdirSync(learnosHome, { recursive: true });

  const copied = [];
  if (importLegacy && fs.existsSync(legacyHome) && !fs.existsSync(markerPath)) {
    for (const name of copyDirs) {
      if (copyDirIfPresent(legacyHome, learnosHome, name)) copied.push(name);
    }
    fs.mkdirSync(path.dirname(markerPath), { recursive: true });
    fs.writeFileSync(markerPath, `${JSON.stringify({
      source: legacyHome,
      target: learnosHome,
      mode: "copy-selected",
      copied,
      createdAt: new Date().toISOString(),
    }, null, 2)}\n`, "utf-8");
  }

  return {
    learnosHome,
    legacyHome,
    migrated: copied.length > 0,
    markerPath,
    copied,
  };
}

module.exports = {
  DEFAULT_COPY_DIRS,
  prepareLearnOSHome,
};
