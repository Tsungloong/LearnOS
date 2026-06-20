import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("desktop first-run branding contract", () => {
  it("brands the onboarding shell as LearnOS before React renders", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "onboarding.html"), "utf-8");

    expect(html).toContain("<title>LearnOS</title>");
    expect(html).not.toContain("<title>HanaAgent</title>");
  });

  it("brands the splash shell as LearnOS before React renders", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "splash.html"), "utf-8");

    expect(html).toContain("<title>LearnOS</title>");
    expect(html).not.toContain("<title>HanaAgent</title>");
  });

  it("keeps the splash window text-only with Goethe lines and no side icon", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "splash.html"), "utf-8");
    const app = fs.readFileSync(path.resolve("desktop", "src", "react", "splash", "SplashApp.tsx"), "utf-8");

    expect(app).toContain("亲爱的朋友");
    expect(app).toContain("一切理论都是灰色的");
    expect(app).toContain("而生命之树常青");
    expect(app).not.toContain("getAvatarPath");
    expect(app).not.toContain("getYuanVisual");
    expect(app).not.toContain("<img");
    expect(app).not.toContain("splash-avatar");
    expect(html).not.toContain(".splash-avatar");
    expect(html).not.toContain("grid-template-columns: 64px");
  });

  it("brands the quick chat shell as LearnOS before React renders", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "quick-chat.html"), "utf-8");

    expect(html).toContain("<title>LearnOS Quick Chat</title>");
    expect(html).not.toContain("<title>Hana Quick Chat</title>");
  });
});
