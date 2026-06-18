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
});
