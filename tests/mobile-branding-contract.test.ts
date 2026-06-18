import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("mobile branding contract", () => {
  it("brands the mobile HTML shell as LearnOS before React renders", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "mobile.html"), "utf-8");

    expect(html).toContain("<title>LearnOS</title>");
    expect(html).not.toContain("HanaAgent");
    expect(html).not.toContain("Hanako");
  });

  it("brands the mobile PWA manifest as LearnOS", () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve("desktop", "src", "mobile-manifest.webmanifest"), "utf-8"));

    expect(manifest.name).toBe("LearnOS");
    expect(manifest.short_name).toBe("LearnOS");
    expect(JSON.stringify(manifest)).not.toMatch(/HanaAgent|Hanako/);
  });

  it("uses LearnOS in the mobile boot failure fallback", () => {
    const source = fs.readFileSync(path.resolve("desktop", "src", "mobile-main.tsx"), "utf-8");

    expect(source).toContain("LearnOS 启动失败");
    expect(source).not.toContain("HanaAgent 启动失败");
  });
});
