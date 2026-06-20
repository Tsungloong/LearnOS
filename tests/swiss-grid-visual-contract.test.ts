import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Swiss grid visual contract", () => {
  it("ships a restrained Swiss Grid Rationalist theme stylesheet", () => {
    const cssPath = path.resolve("desktop", "src", "themes", "swiss-grid.css");
    expect(fs.existsSync(cssPath), `missing ${cssPath}`).toBe(true);

    const css = fs.readFileSync(cssPath, "utf-8");
    expect(css).toContain('[data-theme="swiss-grid"]');
    expect(css).toContain("--sg-red: #D9251D");
    expect(css).toContain("--bg: #FFFFFF");
    expect(css).toContain("--accent: var(--sg-red)");
    expect(css).toContain("--radius-card: 0px");
    expect(css).toContain("--panel-card-shadow: none");
    expect(css).toMatch(/--font-ui:\s*Arial,/);
    expect(css).toMatch(/--font-mono:\s*Consolas,/);
    expect(css).not.toMatch(/linear-gradient|radial-gradient|box-shadow:\s*0\s+\d+px\s+\d{2,}px/i);
    expect(css).not.toContain("letter-spacing: -");
    expect(css).toContain('[class*="input-wrapper"]');
    expect(css).toContain('[class*="learnosModePill"]');
    expect(css).toContain("--green: var(--sg-graphite)");
  });

  it("uses the Swiss grid stylesheet for mobile and quick chat first paint", () => {
    for (const rel of ["desktop/src/mobile.html", "desktop/src/quick-chat.html"]) {
      const html = fs.readFileSync(path.resolve(rel), "utf-8");
      expect(html).toContain('href="themes/swiss-grid.css"');
    }
  });

  it("keeps late-loaded module styles rationalist under Swiss grid", () => {
    const settingsCss = fs.readFileSync(path.resolve("desktop/src/react/settings/Settings.module.css"), "utf-8");
    const mobileCss = fs.readFileSync(path.resolve("desktop/src/react/mobile/mobile-entry.css"), "utf-8");

    expect(settingsCss).toContain(':global(html[data-theme="swiss-grid"]) .agent-card-inner');
    expect(settingsCss).toContain(':global(html[data-theme="swiss-grid"]) .settings-btn-primary');
    expect(settingsCss).toContain("border-radius: 0");
    expect(settingsCss).toContain("box-shadow: none");
    expect(mobileCss).toContain('html[data-theme="swiss-grid"] .resize-handle-left::after');
    expect(mobileCss).toContain("-webkit-mask-image: none");
  });

  it("does not use gradient-clipped text in the theme picker", () => {
    const css = fs.readFileSync(path.resolve("desktop/src/react/settings/Settings.module.css"), "utf-8");
    const autoCard = css.slice(
      css.indexOf('.theme-card[data-theme="auto"]'),
      css.indexOf("/* Font cards */"),
    );

    expect(autoCard).not.toContain("linear-gradient");
    expect(autoCard).not.toContain("background-clip: text");
    expect(autoCard).not.toContain("-webkit-text-fill-color");
  });

  it("restyles the splash shell away from warm paper and round avatar defaults", () => {
    const html = fs.readFileSync(path.resolve("desktop", "src", "splash.html"), "utf-8");

    expect(html).toContain("font-family: Arial, Helvetica, sans-serif");
    expect(html).toContain("background: #FFFFFF");
    expect(html).toContain("border: 1px solid #1A1A1A");
    expect(html).not.toContain("Songti SC");
    expect(html).not.toContain("#F4F0E4");
    expect(html).not.toMatch(/\.splash-avatar\s*\{[^}]*border-radius:\s*50%/s);
    expect(html).not.toContain(".splash-text-row::before");
  });
});
