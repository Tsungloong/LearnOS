import fs from "node:fs";
import { describe, expect, it } from "vitest";

function readText(path: string) {
  return fs.readFileSync(path, "utf-8");
}

describe("LearnOS source package identity", () => {
  it("presents LearnOS, not the legacy assistant brand, at the source package entry points", () => {
    const readme = readText("README.md");
    const readmeEn = readText("README_EN.md");

    expect(readme).toContain("# LearnOS");
    expect(readme).toContain("个性化教学智能体");
    expect(readme).toContain("演示路线");
    expect(readme).toContain("HanaAgent / OpenHanako 兼容层");
    expect(readme).not.toContain("<h1 align=\"center\">HanaAgent</h1>");
    expect(readme).not.toContain("涓");
    expect(readme).not.toContain("鏄");

    expect(readmeEn).toContain("# LearnOS");
    expect(readmeEn).toContain("Demo Path");
    expect(readmeEn).toContain("HanaAgent / OpenHanako compatibility layer");
    expect(readmeEn).not.toContain("HanaAgent Server can host");
  });

  it("keeps release notes and education matrix aligned with the LearnOS demo package", () => {
    const releaseCandidate = readText("build/education-release-candidate.md");
    const matrixScript = readText("scripts/test-education-matrix.mjs");

    expect(releaseCandidate).toContain("Product direction: LearnOS independent mainline");
    expect(releaseCandidate).toContain("Demo target: simple teaching agent loop");
    expect(matrixScript).toContain("\"**/.worktrees/**\"");
  });
});
