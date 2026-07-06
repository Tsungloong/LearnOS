import { describe, expect, it, vi } from "vitest";
import { createPluginContext } from "../core/plugin-context.ts";

function createBus() {
  return { emit() {}, subscribe() {}, request() {}, hasHandler() {} };
}

describe("plugin context session file lookup", () => {
  it("exposes serialized read-only session file lookup", () => {
    const getSessionFile = vi.fn((fileId, options) => ({
      id: fileId,
      sessionPath: options.sessionPath,
      filePath: "/tmp/uploaded.md",
      realPath: "/tmp/uploaded.md",
      displayName: "uploaded.md",
      filename: "uploaded.md",
      ext: "md",
      mime: "text/markdown",
      size: 11,
      kind: "markdown",
      status: "available",
      storageKind: "external",
      privateRegistryField: true,
    }));
    const ctx = createPluginContext({
      pluginId: "education-core",
      pluginDir: "/plugins/education-core",
      dataDir: "/plugin-data/education-core",
      bus: createBus(),
      getSessionFile,
      runtimeContext: {
        studioId: "studio_session_file",
      },
    } as any);

    const file = ctx.getSessionFile("sf_source", { sessionPath: "/sessions/main.jsonl" });

    expect(getSessionFile).toHaveBeenCalledWith("sf_source", { sessionPath: "/sessions/main.jsonl" });
    expect(file).toMatchObject({
      id: "sf_source",
      fileId: "sf_source",
      sessionPath: "/sessions/main.jsonl",
      filePath: "/tmp/uploaded.md",
      displayName: "uploaded.md",
      mime: "text/markdown",
      size: 11,
      resource: {
        studioId: "studio_session_file",
        links: {
          content: "/api/resources/res_sf_source/content",
        },
      },
    });
    expect((file as any).privateRegistryField).toBeUndefined();
  });

  it("can receive session file lookup through the engine registerSessionFile hook", () => {
    const registerSessionFile = Object.assign(vi.fn(), {
      getSessionFile: vi.fn((fileId) => ({
        id: fileId,
        filePath: "/tmp/source.txt",
        filename: "source.txt",
        mime: "text/plain",
        size: 5,
        status: "available",
      })),
    });
    const ctx = createPluginContext({
      pluginId: "education-core",
      pluginDir: "/plugins/education-core",
      dataDir: "/plugin-data/education-core",
      bus: createBus(),
      registerSessionFile,
    } as any);

    expect(ctx.getSessionFile("sf_text")).toMatchObject({
      fileId: "sf_text",
      filename: "source.txt",
    });
    expect(registerSessionFile.getSessionFile).toHaveBeenCalledWith("sf_text", undefined);
  });
});
