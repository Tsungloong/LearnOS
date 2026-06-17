export type EducationRecordKind = "path" | "assessment" | "resource_pack";
export type EducationQualityBucket = "current" | "noise" | "test_mode";

export type EducationRecordQuality = {
  kind: EducationRecordKind;
  bucket: EducationQualityBucket;
  actionable: boolean;
  current: boolean;
  hidden: boolean;
  reasons: string[];
};

export type EducationCollectionQuality = {
  schemaVersion: 1;
  total: number;
  actionable: number;
  current: number;
  hidden: number;
  noise: number;
  testMode: number;
};

const NOISE_TEXT = new Set([
  "当前学习目标",
  "当前主题",
  "个人学习建议",
  "当前学习主题",
  "当前学习路径",
  "学习建议",
  "资源建议",
]);

const NOISE_PATTERNS = [
  /^当前(学习)?(目标|主题|路径)$/,
  /^个人学习建议$/,
  /^暂无/,
  /^待补充/,
  /^示例/,
  /^占位/,
  /^测试(数据|记录)?$/,
];

function compact(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function currentOf(wrapper: any) {
  return wrapper && typeof wrapper === "object" ? wrapper.current : null;
}

function textValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => textValues(item));
  if (value && typeof value === "object") {
    return Object.values(value).flatMap((item) => textValues(item));
  }
  const text = compact(value);
  return text ? [text] : [];
}

function hasNoiseText(values: string[]) {
  return values.some((value) => (
    NOISE_TEXT.has(value) || NOISE_PATTERNS.some((pattern) => pattern.test(value))
  ));
}

function flagTestMode(record: any) {
  const mode = compact(record?.mode || record?.qualityMode || record?.resourceGateMode || record?.metadata?.mode);
  const status = compact(record?.status);
  const tags = Array.isArray(record?.tags) ? record.tags.map(compact) : [];
  return mode === "test_mode"
    || status === "test_mode"
    || tags.includes("test_mode")
    || record?.testMode === true
    || record?.metadata?.testMode === true;
}

function hasPathEvidence(record: any) {
  const steps = Array.isArray(record?.steps) ? record.steps : [];
  const todos = Array.isArray(record?.todoItems) ? record.todoItems : [];
  return compact(record?.courseGoal) !== ""
    && (steps.some((step: any) => compact(step?.title || step?.topic)) || todos.some((todo: any) => compact(todo?.content)));
}

function hasAssessmentEvidence(record: any) {
  const evidence = Array.isArray(record?.evidence) ? record.evidence : [];
  const masteryUpdates = Array.isArray(record?.masteryUpdates) ? record.masteryUpdates : [];
  const errorPatterns = Array.isArray(record?.errorPatterns) ? record.errorPatterns : [];
  return evidence.length > 0 || masteryUpdates.length > 0 || errorPatterns.some((item) => compact(item));
}

function hasResourcePackEvidence(record: any) {
  const artifacts = Array.isArray(record?.artifacts) ? record.artifacts : [];
  const stageFiles = Array.isArray(record?.delivery?.stageFiles) ? record.delivery.stageFiles : [];
  return compact(record?.title) !== ""
    && (record?.status === "ready" || record?.delivery?.ready === true || artifacts.length > 0 || stageFiles.length > 0);
}

function hasRecordIdentity(kind: EducationRecordKind, record: any) {
  const id = kind === "path"
    ? record?.pathId
    : kind === "assessment"
      ? record?.assessmentId
      : record?.packId;
  return compact(id) !== "";
}

function qualityForCurrent(kind: EducationRecordKind, record: any): EducationRecordQuality {
  const reasons: string[] = [];
  const candidateText = kind === "path"
    ? [
        compact(record?.courseGoal),
        ...textValues(record?.steps).slice(0, 8),
        ...textValues(record?.todoItems).slice(0, 8),
      ]
    : kind === "assessment"
      ? [
          compact(record?.topic),
          ...textValues(record?.evidence).slice(0, 8),
          ...textValues(record?.masteryUpdates).slice(0, 8),
          ...textValues(record?.errorPatterns).slice(0, 8),
        ]
      : [
          compact(record?.title),
          ...textValues(record?.artifacts).slice(0, 8),
          ...textValues(record?.delivery).slice(0, 8),
        ];

  if (!record || typeof record !== "object") reasons.push("missing_current");
  if (flagTestMode(record)) reasons.push("test_mode");
  if (hasNoiseText(candidateText)) reasons.push("synthetic_text");

  const hasEvidence = kind === "path"
    ? hasPathEvidence(record)
    : kind === "assessment"
      ? hasAssessmentEvidence(record)
      : hasResourcePackEvidence(record);
  if (!hasEvidence && !hasRecordIdentity(kind, record)) reasons.push("insufficient_evidence");

  const bucket: EducationQualityBucket = reasons.includes("test_mode")
    ? "test_mode"
    : reasons.length > 0
      ? "noise"
      : "current";

  return {
    kind,
    bucket,
    actionable: bucket === "current",
    current: bucket === "current",
    hidden: bucket !== "current",
    reasons,
  };
}

function withQuality(wrapper: any, kind: EducationRecordKind, collectionQuality?: EducationCollectionQuality) {
  const quality = qualityForCurrent(kind, currentOf(wrapper));
  return {
    ...wrapper,
    quality,
    meta: {
      ...(wrapper && typeof wrapper === "object" && wrapper.meta && typeof wrapper.meta === "object" ? wrapper.meta : {}),
      qualitySchemaVersion: 1,
      ...(collectionQuality ? { collectionQuality } : {}),
    },
  };
}

function summarize(items: Array<{ quality: EducationRecordQuality }>): EducationCollectionQuality {
  return {
    schemaVersion: 1,
    total: items.length,
    actionable: items.filter((item) => item.quality.actionable).length,
    current: items.filter((item) => item.quality.current).length,
    hidden: items.filter((item) => item.quality.hidden).length,
    noise: items.filter((item) => item.quality.bucket === "noise").length,
    testMode: items.filter((item) => item.quality.bucket === "test_mode").length,
  };
}

export function buildQualityCollection(items: any[], kind: EducationRecordKind) {
  const classified = (Array.isArray(items) ? items : []).map((item) => withQuality(item, kind));
  const quality = summarize(classified);
  const visible = classified
    .filter((item) => item.quality.actionable)
    .map((item) => withQuality(item, kind, quality));
  const hidden = classified
    .filter((item) => item.quality.hidden)
    .map((item) => withQuality(item, kind, quality));

  Object.defineProperties(visible, {
    quality: { value: quality, enumerable: true },
    meta: {
      value: {
        schemaVersion: 1,
        quality,
      },
      enumerable: true,
    },
    hidden: { value: hidden, enumerable: true },
  });

  return visible;
}
