import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getYuanVisual, moodLabelForYuan, normalizeYuan } from "../shared/yuan-visuals.ts";

const goldenTreeAssetHashes: Record<string, string> = {
  ".github/assets/HanaAgent-280.png": "46d681844c99ef55a46cd321abdc9ac4f9e7a1aa140db7243e0f0395b84bbd1b",
  "desktop/src/icon.png": "d25e865e6577d7da47441d6ecdf1f625e24287b0c16337b89309a0f8af876f2d",
  "desktop/src/assets/Hanako.png": "10f89528ddd02bc932a03a20693a97d3c768c10ed9204c798608cfdf3d5547e6",
  "desktop/src/assets/Kong.png": "d457620d479cf0b8edb28d8e80ee0124632c7216de4604c022122b97bb7866cd",
  "desktop/src/assets/kong-banner.jpg": "6708cdab802f36d1d13e5845435228ecee0a5f7c8a6116d410f2ad1f1e7b64c6",
  "desktop/src/assets/character-cards/yuan-hanako-emblem.png": "86db3aa834e7597c8ca9e7956d1b5a32813ac6c83e8bc365b60b91e3e046d4c8",
  "desktop/src/assets/character-cards/yuan-hanako-card-back.png": "7aa3cd1b745ec2193b22446105d46325c18a17dd9025d033057de12b3d140a6d",
  "desktop/src/assets/character-cards/yuan-kong-emblem.png": "86db3aa834e7597c8ca9e7956d1b5a32813ac6c83e8bc365b60b91e3e046d4c8",
  "desktop/src/assets/character-cards/yuan-kong-card-back.png": "7aa3cd1b745ec2193b22446105d46325c18a17dd9025d033057de12b3d140a6d",
};

describe("yuan visuals", () => {
  it("keeps legacy-named yuan assets on the golden tree identity", () => {
    for (const [relativePath, expectedHash] of Object.entries(goldenTreeAssetHashes)) {
      const digest = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(process.cwd(), relativePath)))
        .digest("hex");
      expect(`${relativePath}:${digest}`).toBe(`${relativePath}:${expectedHash}`);
    }
  });

  it("keeps the desktop and CLI yuan symbolism in one place", () => {
    expect(getYuanVisual("hanako")).toMatchObject({
      symbol: "✿",
      moodLabel: "MOOD",
      accent: "#537D96",
      avatar: "Hanako.png",
    });
    expect(getYuanVisual("butter")).toMatchObject({
      symbol: "❊",
      moodLabel: "PULSE",
      accent: "#5BA88C",
      avatar: "Butter.png",
    });
    expect(getYuanVisual("ming")).toMatchObject({
      symbol: "◈",
      moodLabel: "REFLECT",
      accent: "#8BA4B4",
      avatar: "Ming.png",
    });
    expect(getYuanVisual("kong")).toMatchObject({
      symbol: "○",
      moodLabel: "YUAN",
      accent: "#6B6F73",
      avatar: "Kong.png",
    });
  });

  it("falls back to hanako for unknown yuan values", () => {
    expect(normalizeYuan("unknown")).toBe("hanako");
    expect(moodLabelForYuan("unknown")).toBe("✿ MOOD");
  });
});
