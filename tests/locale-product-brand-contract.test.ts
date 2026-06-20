import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LOCALE_FILES = ["zh.json", "en.json", "zh-TW.json", "ja.json", "ko.json"];
const LEGACY_PRODUCT_RE = /HanaAgent|OpenHanako/;
const LEGACY_ONBOARDING_RE = /HanaAgent|OpenHanako|Hanako|\u5c0f\u82b1|\u273f/;
const LEGACY_VISIBLE_COPY_RE = /Hana Gallery|Hana service|Restart Hana|Remote Hana|Local Hana|local Hana|Hana instance|Hana connection|\u624b\u673a\u8bbf\u95ee Hana|\u6b63\u5728\u8fde\u63a5 Hana|Hana \u6709\u65b0\u7248\u672c|\u5141\u8bb8 Hana|Hana \u60f3|\u5c0f\u82b1\u7f8e\u672f|\u5c0f\u82b1\u7f8e\u8853|\u5c0f\u82b1\u7f8e\u672f\u9986|\u30ed\u30fc\u30ab\u30eb Hana|Hana \u30b5\u30fc\u30d3\u30b9|Hana \u306e|Hana \u3092|Hana \u306b|Hana \u63a5\u7d9a|\ub85c\uceec Hana|\uc0c8 Hana|Hana \ubc84\uc804|Hana \uc11c\ube44\uc2a4|Hana\ub97c|Hana\uc5d0|Hana\ub85c/;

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

  it("does not expose legacy Hana service, gallery, or access copy in user-visible locale strings", () => {
    const hits: string[] = [];

    for (const file of LOCALE_FILES) {
      const fullPath = path.join(process.cwd(), "desktop", "src", "locales", file);
      const json = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
      for (const item of flattenStrings(json)) {
        if (LEGACY_VISIBLE_COPY_RE.test(item.value)) {
          hits.push(`${file}:${item.key}=${item.value}`);
        }
      }
    }

    expect(hits).toEqual([]);
  });
});
