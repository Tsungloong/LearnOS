import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const MAIN_PATH = path.join(process.cwd(), "desktop", "main.cjs");
const PRELOAD_PATH = path.join(process.cwd(), "desktop", "preload.cjs");
const PLATFORM_FALLBACK_PATH = path.join(process.cwd(), "desktop", "src", "modules", "platform.js");

describe("desktop HTML preview routing", () => {
  it("routes local HTML previews through a dedicated native WebContentsView host", () => {
    const source = fs.readFileSync(MAIN_PATH, "utf-8");

    expect(source).toContain("_htmlPreviewViews");
    expect(source).not.toContain("_closeAllHtmlPreviewViews");
    expect(source).toContain("function _showHtmlPreviewView");
    expect(source).toContain("function _closeHtmlPreviewView");
    expect(source).toContain("function _isAllowedHtmlPreviewUrl");
    expect(source).toContain('wrapIpcBestEffortHandler("html-preview-show"');
    expect(source).toContain('wrapIpcBestEffortHandler("html-preview-update-bounds"');
    expect(source).toContain('wrapIpcBestEffortHandler("html-preview-close"');
  });

  it("keeps the desktop bridge free of HTML preview native-host commands", () => {
    const preloadSource = fs.readFileSync(PRELOAD_PATH, "utf-8");
    const platformSource = fs.readFileSync(PLATFORM_FALLBACK_PATH, "utf-8");

    expect(preloadSource).not.toContain("showHtmlPreview");
    expect(preloadSource).not.toContain("updateHtmlPreviewBounds");
    expect(preloadSource).not.toContain("closeHtmlPreview");
    expect(platformSource).not.toContain("showHtmlPreview");
    expect(platformSource).not.toContain("updateHtmlPreviewBounds");
    expect(platformSource).not.toContain("closeHtmlPreview");
  });
});
