import fs from "node:fs";
import path from "node:path";

const REQUIRED_FILES = [
  "config.yaml",
  "identity.md",
  "ishiki.md",
  "public-ishiki.md",
  "description.md",
  "pinned.md",
];

function templateRoot(ctx: any) {
  return path.join(String(ctx?.pluginDir || path.resolve("plugins", "education-core")), "agent-templates");
}

function readFirstLine(filePath: string) {
  try {
    return fs.readFileSync(filePath, "utf-8").split(/\r?\n/).find((line) => line.trim()) || "";
  } catch {
    return "";
  }
}

function listTemplates(root: string) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const dir = path.join(root, entry.name);
      const description = readFirstLine(path.join(dir, "description.md")).replace(/^#\s*/, "");
      const missingFiles = REQUIRED_FILES.filter((name) => !fs.existsSync(path.join(dir, name)));
      return {
        id: entry.name,
        path: dir,
        description,
        files: [...REQUIRED_FILES],
        compatible: missingFiles.length === 0,
        missingFiles,
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

export default function registerEducationTeacherTemplateRoutes(app: any, ctx: any) {
  app.get("/teacher-templates", (c: any) => {
    const root = templateRoot(ctx);
    return c.json({
      ok: true,
      root,
      installTargetHint: "%LEARNOS_HOME%/agents/<agentId> (legacy: %HANA_HOME%/agents/<agentId>)",
      templates: listTemplates(root),
      meta: {
        pluginId: ctx.pluginId,
        schemaVersion: 1,
        requiredFiles: REQUIRED_FILES,
        avatarStatus: "pending_art_direction",
      },
    });
  });
}
