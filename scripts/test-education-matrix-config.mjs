import fs from "node:fs";
import path from "node:path";

export const EDUCATION_MATRIX_LAYERS = [
  {
    name: "bridge",
    kind: "prefix",
    directory: "tests",
    prefix: "bridge-",
    extensions: [".test.ts"],
  },
  {
    name: "plugin",
    kind: "prefix",
    directory: "tests",
    prefix: "plugin-",
    extensions: [".test.ts", ".test.tsx"],
  },
  {
    name: "memory",
    kind: "prefix",
    directory: "tests",
    prefix: "memory-",
    extensions: [".test.ts"],
  },
  {
    name: "workflow",
    kind: "prefix",
    directory: "tests",
    prefix: "workflow-",
    extensions: [".test.ts"],
  },
  {
    name: "desktop-settings",
    kind: "explicit",
    paths: [
      "desktop/src/react/settings/tabs/__tests__/PluginsTab.test.tsx",
    ],
  },
  {
    name: "workbench-dom",
    kind: "explicit",
    paths: [
      "desktop/src/react/__tests__/use-education-data.test.tsx",
      "tests/education-contract.integration.test.ts",
      "tests/education-core-page-dom.test.ts",
      "tests/learnos-course-builder-dom.test.ts",
    ],
  },
  {
    name: "agent-loop",
    kind: "explicit",
    paths: [
      "tests/education-agent-loop.test.ts",
      "tests/education-sources-e2e.test.ts",
    ],
  },
];

function collectPrefixLayerTests(rootDir, layer) {
  const absoluteDir = path.join(rootDir, layer.directory);
  const entries = fs.readdirSync(absoluteDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.startsWith(layer.prefix))
    .filter((name) => layer.extensions.some((extension) => name.endsWith(extension)))
    .map((name) => path.posix.join(layer.directory, name))
    .sort();
}

function collectExplicitLayerTests(layer) {
  return [...layer.paths];
}

export function collectEducationMatrixTests(rootDir) {
  return EDUCATION_MATRIX_LAYERS.flatMap((layer) => {
    if (layer.kind === "explicit") {
      return collectExplicitLayerTests(layer);
    }

    return collectPrefixLayerTests(rootDir, layer);
  });
}
