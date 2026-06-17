import fs from "fs";
import os from "os";
import path from "path";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFsRoute } from "../server/routes/fs.ts";

function canCreateSymlinkType(type) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "hana-symlink-probe-"));
  try {
    const target = path.join(tempRoot, type === "file" ? "target.txt" : "target");
    const linkPath = path.join(tempRoot, "link");
    if (type === "file") fs.writeFileSync(target, "x", "utf-8");
    else fs.mkdirSync(target, { recursive: true });
    fs.symlinkSync(target, linkPath, type);
    fs.lstatSync(linkPath);
    return true;
  } catch (err) {
    if (err?.code === "EPERM" || err?.code === "EACCES" || err?.code === "ENOTSUP") return false;
    throw err;
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

const canCreateFileSymlink = canCreateSymlinkType("file");
const directoryLinkType = canCreateSymlinkType("dir") ? "dir" : canCreateSymlinkType("junction") ? "junction" : null;

describe("fs route", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "hana-fs-route-"));

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
    fs.mkdirSync(tempRoot, { recursive: true });
  });

  function buildApp({ hanakoHome, workspace }) {
    const app = new Hono();
    const engine = {
      hanakoHome,
      currentAgentId: "hana",
      getHomeCwd: vi.fn((agentId) => agentId === "hana" ? workspace : null),
      getAgent(id) {
        if (id !== "hana") return null;
        return {
          id: "hana",
          config: { desk: { home_folder: workspace } },
          deskManager: {},
        };
      },
    };
    app.route("/api", createFsRoute(engine));
    return app;
  }

  it.skipIf(!canCreateFileSymlink && !directoryLinkType)("rejects symlink escapes from an allowed workspace", async () => {
    const hanakoHome = path.join(tempRoot, "hanako");
    const workspace = path.join(tempRoot, "workspace");
    const outsideDir = path.join(tempRoot, "outside");
    fs.mkdirSync(path.join(hanakoHome, "user"), { recursive: true });
    fs.mkdirSync(workspace, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });

    const outsideFile = path.join(outsideDir, "secret.txt");
    let linkedFile = path.join(workspace, "secret-link.txt");
    fs.writeFileSync(outsideFile, "top secret", "utf-8");
    if (canCreateFileSymlink) {
      fs.symlinkSync(outsideFile, linkedFile, "file");
    } else {
      const linkedDir = path.join(workspace, "outside-link");
      fs.symlinkSync(outsideDir, linkedDir, directoryLinkType);
      linkedFile = path.join(linkedDir, "secret.txt");
    }

    const app = buildApp({ hanakoHome, workspace });
    const res = await app.request(`/api/fs/read?path=${encodeURIComponent(linkedFile)}`);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "path not allowed" });
  });

  it("keeps missing files inside the workspace as 404 instead of 403", async () => {
    const hanakoHome = path.join(tempRoot, "hanako");
    const workspace = path.join(tempRoot, "workspace");
    fs.mkdirSync(path.join(hanakoHome, "user"), { recursive: true });
    fs.mkdirSync(workspace, { recursive: true });

    const missingFile = path.join(workspace, "missing.txt");
    const app = buildApp({ hanakoHome, workspace });
    const res = await app.request(`/api/fs/read?path=${encodeURIComponent(missingFile)}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "file not found" });
  });
});
