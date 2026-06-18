import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LOCALE_FILES = ["zh.json", "en.json", "zh-TW.json", "ja.json", "ko.json"];
const LEGACY_PRODUCT_RE = /HanaAgent|OpenHanako/;
const LEGACY_ONBOARDING_RE = /HanaAgent|OpenHanako|Hanako|\u5c0f\u82b1|\u273f/;

function flattenStrings(value: unknown, prefix = ""): Array<{ key: string; value: string }> {
  if (typeof value === "string") return [{ key: prefix, value }];
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => flattenStrings(item, `${prefix}[${index}]`));
  }
  return Object.entries(value).flatMap(([key, child]) => (
    flattenStrings(child, prefix ? `${prefix}.${key}` : key)
  ));
}

describe("locale product brand contract", () => {
  it("does not expose legacy product names in LearnOS locale strings", () => {
    const hits: string[] = [];

    for (const file of LOCALE_FILES) {
      const fullPath = path.join(process.cwd(), "desktop", "src", "locales", file);
      const json = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
      for (const item of flattenStrings(json)) {
        if (LEGACY_PRODUCT_RE.test(item.value)) {
          hits.push(`${file}:${item.key}=${item.value}`);
        }
      }
    }

    expect(hits).toEqual([]);
  });

  it("keeps the first-run onboarding welcome LearnOS-branded in every locale", () => {
    const hits: string[] = [];

    for (const file of LOCALE_FILES) {
      const fullPath = path.join(process.cwd(), "desktop", "src", "locales", file);
      const json = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
      expect(json.onboarding?.welcome?.title, file).toBe("LearnOS");

      const onboardingStrings = [
        ...flattenStrings(json.onboarding?.welcome, "onboarding.welcome"),
        ...flattenStrings(json.onboarding?.name, "onboarding.name"),
      ];
      for (const item of onboardingStrings) {
        if (LEGACY_ONBOARDING_RE.test(item.value)) {
          hits.push(`${file}:${item.key}=${item.value}`);
        }
      }
    }

    expect(hits).toEqual([]);
  });
});
