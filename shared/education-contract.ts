export const EDUCATION_CONTRACT_VERSION = 1 as const;
export const EDUCATION_BROWSER_CONTRACT_ELEMENT_ID = "learnos-education-contract" as const;

export interface EducationResponseMeta {
  pluginId: string;
  schemaVersion: 1;
  count?: number;
  [key: string]: unknown;
}

export interface EducationProfileResponse<TProfile extends object = Record<string, unknown>> {
  studentId: string;
  profile: TProfile;
  links?: Record<string, string>;
  meta: EducationResponseMeta;
}

export interface EducationItemsResponse<TItem = unknown> {
  studentId: string;
  items: TItem[];
  meta: EducationResponseMeta;
}

export interface EducationAssessmentResponse<TItem = unknown, TResourcePack = unknown>
  extends EducationItemsResponse<TItem> {
  resourcePacks: TResourcePack[];
}

export interface EducationSidecarState<TEvent = unknown> {
  events: TEvent[];
  [key: string]: unknown;
}

export interface EducationSidecarResponse<
  TState extends EducationSidecarState = EducationSidecarState,
> {
  studentId: string;
  state: TState;
  meta: EducationResponseMeta;
}

export interface EducationReflectionResponse<
  TReflection extends object = Record<string, unknown>,
> {
  ok: true;
  studentId: string;
  reflection: TReflection;
  meta: EducationResponseMeta;
}

export interface EducationCourseListResponse<TCourse = unknown> {
  ok: true;
  plugin: string;
  stored: boolean;
  courses: TCourse[];
  meta: { count: number; [key: string]: unknown };
}

export interface EducationCourseDetailResponse<
  TCourse extends object = Record<string, unknown>,
  TIndex extends object = Record<string, unknown>,
> {
  ok: true;
  plugin: string;
  course: TCourse;
  index: TIndex;
}

export interface EducationCourseBuildResponse<
  TBuild extends object = Record<string, unknown>,
> {
  ok: true;
  plugin: string;
  courseId: string;
  build: TBuild;
  stored?: boolean;
}

export const EDUCATION_ERROR_CODE = {
  CONTRACT_INVALID_RESPONSE: "EDUCATION_CONTRACT_INVALID_RESPONSE",
  UNKNOWN: "EDUCATION_UNKNOWN_ERROR",
  ACTION_REQUIRES_REAL_LEARNING_SIGNAL: "EDUCATION_ACTION_REQUIRES_REAL_LEARNING_SIGNAL",
  SUGGESTION_REQUIRES_REAL_SIGNAL: "EDUCATION_SUGGESTION_REQUIRES_REAL_SIGNAL",
  SESSION_SYNC_REQUIRES_SESSION_PATH: "EDUCATION_SESSION_SYNC_REQUIRES_SESSION_PATH",
  SESSION_SYNC_BUS_UNAVAILABLE: "EDUCATION_SESSION_SYNC_BUS_UNAVAILABLE",
  SESSION_HISTORY_READ_FAILED: "EDUCATION_SESSION_HISTORY_READ_FAILED",
  INVALID_STUDENT_ID: "invalid_student_id",
  INVALID_COURSE_ID: "invalid_course_id",
  INVALID_BUILD_ID: "invalid_build_id",
  INVALID_ROOT_PATH: "invalid_root_path",
  INVALID_DECISION: "invalid_decision",
  INVALID_COURSE_STATE: "invalid_course_state",
  INVALID_ENUM: "invalid_enum",
  COURSE_EXISTS: "course_exists",
  COURSE_STORE_UNAVAILABLE: "course_store_unavailable",
  COURSE_NOT_FOUND: "course_not_found",
  COURSE_PUBLISHED: "course_published",
  BUILD_NOT_FOUND: "build_not_found",
  BUILD_NOT_READY: "build_not_ready",
  STALE_BUILD: "stale_build",
  ITEM_NOT_FOUND: "item_not_found",
  RESOURCE_GATE_NOT_SATISFIED: "resource_gate_not_satisfied",
  NO_READY_SOURCES: "no_ready_sources",
  INVALID_SOURCE: "invalid_source",
  UNSUPPORTED_FORMAT: "unsupported_format",
  FILE_NOT_FOUND: "file_not_found",
  PARSE_FAILED: "parse_failed",
  EMPTY_CONTENT: "empty_content",
  LIMIT_EXCEEDED: "limit_exceeded",
  SOURCE_NOT_FOUND: "source_not_found",
  SOURCE_NOT_REINDEXABLE: "source_not_reindexable",
  NOTE_NOT_FOUND: "note_not_found",
} as const;

export type EducationErrorCode = (typeof EDUCATION_ERROR_CODE)[keyof typeof EDUCATION_ERROR_CODE];

export const EDUCATION_ERROR_CODES: readonly EducationErrorCode[] = Object.freeze(
  Object.values(EDUCATION_ERROR_CODE),
);

export interface EducationErrorEnvelope {
  ok: false;
  error:
    | EducationErrorCode
    | {
        code: EducationErrorCode;
        message?: string;
        [key: string]: unknown;
      };
  code?: EducationErrorCode;
  [key: string]: unknown;
}

export const EDUCATION_ERROR_LABELS_ZH_CN: Readonly<Record<EducationErrorCode, string>> = {
  [EDUCATION_ERROR_CODE.CONTRACT_INVALID_RESPONSE]: "教育数据格式不符合约定，请刷新后重试。",
  [EDUCATION_ERROR_CODE.UNKNOWN]: "发生未知错误，请稍后重试。",
  [EDUCATION_ERROR_CODE.ACTION_REQUIRES_REAL_LEARNING_SIGNAL]: "请先提供真实的学习信号，再执行这项操作。",
  [EDUCATION_ERROR_CODE.SUGGESTION_REQUIRES_REAL_SIGNAL]: "当前没有足够的真实学习信号，暂时不能采纳这条建议。",
  [EDUCATION_ERROR_CODE.SESSION_SYNC_REQUIRES_SESSION_PATH]: "当前工作台没有绑定会话，无法同步对话。",
  [EDUCATION_ERROR_CODE.SESSION_SYNC_BUS_UNAVAILABLE]: "对话同步服务暂时不可用，请稍后重试。",
  [EDUCATION_ERROR_CODE.SESSION_HISTORY_READ_FAILED]: "读取对话历史失败，请稍后重试。",
  [EDUCATION_ERROR_CODE.INVALID_STUDENT_ID]: "学习者标识无效。",
  [EDUCATION_ERROR_CODE.INVALID_COURSE_ID]: "课程标识无效。",
  [EDUCATION_ERROR_CODE.INVALID_BUILD_ID]: "构建草稿标识无效。",
  [EDUCATION_ERROR_CODE.INVALID_ROOT_PATH]: "课程资料目录无效。",
  [EDUCATION_ERROR_CODE.INVALID_DECISION]: "审查决定无效。",
  [EDUCATION_ERROR_CODE.INVALID_COURSE_STATE]: "当前课程状态不允许执行这项操作。",
  [EDUCATION_ERROR_CODE.INVALID_ENUM]: "提交的选项无效。",
  [EDUCATION_ERROR_CODE.COURSE_EXISTS]: "同名课程已存在，请更换标题或先处理原课程。",
  [EDUCATION_ERROR_CODE.COURSE_STORE_UNAVAILABLE]: "课程存储暂时不可用，请稍后重试。",
  [EDUCATION_ERROR_CODE.COURSE_NOT_FOUND]: "找不到对应的课程。",
  [EDUCATION_ERROR_CODE.COURSE_PUBLISHED]: "课程已发布，不能再修改。",
  [EDUCATION_ERROR_CODE.BUILD_NOT_FOUND]: "找不到对应的构建草稿。",
  [EDUCATION_ERROR_CODE.BUILD_NOT_READY]: "还有未通过的草稿项，暂时不能发布。",
  [EDUCATION_ERROR_CODE.STALE_BUILD]: "这份草稿已被更新的构建取代，请刷新后重试。",
  [EDUCATION_ERROR_CODE.ITEM_NOT_FOUND]: "找不到对应的草稿项。",
  [EDUCATION_ERROR_CODE.RESOURCE_GATE_NOT_SATISFIED]: "当前学习信号未达到资源建议条件。",
  [EDUCATION_ERROR_CODE.NO_READY_SOURCES]: "请先选择已经解析完成的学习材料。",
  [EDUCATION_ERROR_CODE.INVALID_SOURCE]: "学习材料无效。",
  [EDUCATION_ERROR_CODE.UNSUPPORTED_FORMAT]: "暂不支持这种学习材料格式。",
  [EDUCATION_ERROR_CODE.FILE_NOT_FOUND]: "找不到对应的学习材料文件。",
  [EDUCATION_ERROR_CODE.PARSE_FAILED]: "学习材料解析失败，请检查文件后重试。",
  [EDUCATION_ERROR_CODE.EMPTY_CONTENT]: "学习材料没有可解析的内容。",
  [EDUCATION_ERROR_CODE.LIMIT_EXCEEDED]: "学习材料超过允许的限制。",
  [EDUCATION_ERROR_CODE.SOURCE_NOT_FOUND]: "找不到对应的学习材料。",
  [EDUCATION_ERROR_CODE.SOURCE_NOT_REINDEXABLE]: "这份学习材料暂时不能重新解析。",
  [EDUCATION_ERROR_CODE.NOTE_NOT_FOUND]: "找不到对应的学习笔记。",
};

export const EDUCATION_LABELS_ZH_CN = {
  action: {
    bootstrap: "一键更新",
    profile: "更新画像",
    path: "生成路径",
    assessment: "记录评估",
    "resource-pack": "生成资源建议",
  },
  status: {
    ready: "可使用",
    loaded: "已加载",
    completed: "已完成",
    planned: "已规划",
    failed: "失败",
    error: "出错",
    aborted: "已中止",
    pending: "等待中",
    pending_artifacts: "等待建议",
    profile_analyzed: "画像已更新",
    path_planned: "路径已生成",
    learning_assessed: "评估已记录",
    resource_pack_orchestrated: "资源建议已生成",
  },
  thinkingIntensity: {
    light: "轻量",
    normal: "正常",
    deep: "深入",
  },
  resourceGateMode: {
    off: "关闭",
    manual: "手动",
    strict_review: "严格审查",
    test_mode: "测试模式",
  },
  nextTurnAffects: {
    none: "不影响下一轮",
    accepted_once: "仅影响下一轮一次",
  },
  memoryStatus: {
    available: "长期记忆可读取",
    ready: "记忆已读取",
    sessionPath_unavailable: "当前对话尚未绑定，长期记忆暂不可用",
    bus_unavailable: "记忆服务暂不可用",
    memory_read_failed: "记忆读取失败",
    temporary_only: "仅保留临时记忆",
    profile_projection: "学习画像投影",
    confirm_long_term: "确认后写入长期记忆",
  },
  memoryKind: {
    temporary: "临时记忆",
    temporary_only: "临时记忆",
    profile: "学习画像",
    learning_profile: "学习画像",
    education_profile: "学习画像",
    profile_projection: "画像投影记忆",
    fact: "学习事实",
    learning_fact: "学习事实",
    preference: "学习偏好",
    learning_preference: "学习偏好",
    goal: "学习目标",
    learning_goal: "学习目标",
    progress: "学习进度",
    learning_progress: "学习进度",
    weakness: "薄弱点",
    misconception: "易错认知",
    error_pattern: "错误模式",
    mastery: "掌握情况",
    assessment: "学习评估",
    reflection: "学习反思",
    summary: "学习摘要",
    note: "学习笔记",
    path: "学习路径",
    resource: "学习资源",
    long_term: "长期记忆",
    confirm_long_term: "待确认的长期记忆",
  },
  triggerSource: {
    initial: "初始状态",
    unknown: "其他来源",
    workbench_state: "工作台设置",
    session_sync: "对话同步",
    suggestion_accept: "采纳建议",
    suggestion_dismiss: "暂不采用建议",
    next_turn_context_consumed: "下一轮策略已使用",
    strategy_consumed: "一次性策略已使用",
    strategy_dismissed: "一次性策略已撤销",
    strategy_expired: "一次性策略已过期",
    explicit_profile: "明确更新学习画像",
    explicit_path: "明确生成学习路径",
    explicit_assessment: "明确记录学习评估",
    "explicit_resource-pack": "明确生成资源建议",
    explicit_bootstrap: "明确更新教育工作台",
  },
  teachingSpec: {
    turn_observation: "教学观察",
    profile_candidate: "画像候选",
    resource_offer: "资源建议",
    resource_generation: "资源生成",
    adversarial_review: "对抗审查",
    assessment_update: "学习评估",
    path_adjustment: "路径调整",
    misconception_probe: "错因探测",
  },
  handoffNode: {
    profile: "学习画像",
    profile_candidate: "画像候选",
    path: "学习路径",
    assessment: "学习评估",
    resource_offer: "资源建议",
    resource_generation: "资源生成",
    adversarial_review: "对抗审查",
    misconception_probe: "错因探测",
  },
  traceLevel: {
    observe: "旁路观察",
    suggest: "资源建议",
    review: "审查",
    ask_to_apply: "等待采纳",
    apply_once: "仅应用一次",
  },
  traceReasonCode: {
    explicit_request: "学生明确索要",
    repeated_confusion: "反复困惑",
    practice_failed: "练习失败",
    path_requires_resource: "路径需要资源",
    insufficient_signal: "信号不足",
    cooldown_active: "建议冷却中",
    resource_gate_off: "资源机关关闭",
  },
  traceEventType: {
    observation_created: "生成教学观察",
    resource_gate_suggested: "给出资源建议",
    review_completed: "完成审查",
    threshold_checked: "检查建议条件",
    teacher_suggested: "给出导师建议",
    strategy_consumed: "使用一次性策略",
  },
  traceProfileStatus: {
    candidate: "候选",
    confirmed: "已确认",
    stable: "稳定",
  },
  traceDriftField: {
    "offer.allowed": "是否给出资源建议",
    "offer.reasonCode": "触发原因",
    "profileWrite.status": "画像写入状态",
    "stateEvent.type": "决策动作",
    "stateEvent.level": "决策层级",
    primarySpecId: "教学决策类型",
  },
  courseStatus: {
    draft: "草稿",
    in_review: "审查中",
    published: "已发布",
  },
  courseQuality: {
    pass: "通过",
    partial: "部分达标",
    revise: "需修改",
  },
  courseTeacherDecision: {
    pending: "待审查",
    approve: "已通过",
    revise: "已退回",
  },
  courseDraftSection: {
    goal: "学习目标",
    sourceExcerpts: "来源摘录",
    teachingMoves: "教学动作",
    checkQuestion: "检查题",
    answerGuide: "答案提示",
  },
} as const;

export type EducationLabelGroup = keyof typeof EDUCATION_LABELS_ZH_CN;

type EducationFieldType = "array" | "boolean" | "literal" | "number" | "object" | "string";

export interface EducationFieldRequirement {
  path: readonly string[];
  type: EducationFieldType;
  value?: string | number | boolean;
}

export interface EducationResponseShape {
  collectionPath?: readonly string[];
  valuePath?: readonly string[];
  required: readonly EducationFieldRequirement[];
}

const STUDENT_META_REQUIREMENTS = [
  { path: ["studentId"], type: "string" },
  { path: ["meta"], type: "object" },
  { path: ["meta", "pluginId"], type: "string" },
  { path: ["meta", "schemaVersion"], type: "literal", value: 1 },
] as const satisfies readonly EducationFieldRequirement[];

export const EDUCATION_RESPONSE_SHAPES = {
  profile: {
    valuePath: ["profile"],
    required: [
      ...STUDENT_META_REQUIREMENTS,
      { path: ["profile"], type: "object" },
    ],
  },
  paths: {
    collectionPath: ["items"],
    required: [
      ...STUDENT_META_REQUIREMENTS,
      { path: ["items"], type: "array" },
    ],
  },
  assessments: {
    collectionPath: ["items"],
    required: [
      ...STUDENT_META_REQUIREMENTS,
      { path: ["items"], type: "array" },
      { path: ["resourcePacks"], type: "array" },
    ],
  },
  resourcePacks: {
    collectionPath: ["items"],
    required: [
      ...STUDENT_META_REQUIREMENTS,
      { path: ["items"], type: "array" },
    ],
  },
  sidecar: {
    collectionPath: ["state", "events"],
    valuePath: ["state"],
    required: [
      ...STUDENT_META_REQUIREMENTS,
      { path: ["state"], type: "object" },
      { path: ["state", "events"], type: "array" },
    ],
  },
  reflection: {
    valuePath: ["reflection"],
    required: [
      { path: ["ok"], type: "literal", value: true },
      ...STUDENT_META_REQUIREMENTS,
      { path: ["reflection"], type: "object" },
    ],
  },
  courseList: {
    collectionPath: ["courses"],
    required: [
      { path: ["ok"], type: "literal", value: true },
      { path: ["plugin"], type: "string" },
      { path: ["stored"], type: "boolean" },
      { path: ["courses"], type: "array" },
      { path: ["meta"], type: "object" },
      { path: ["meta", "count"], type: "number" },
    ],
  },
  courseDetail: {
    valuePath: ["course"],
    required: [
      { path: ["ok"], type: "literal", value: true },
      { path: ["plugin"], type: "string" },
      { path: ["course"], type: "object" },
      { path: ["index"], type: "object" },
    ],
  },
  courseBuild: {
    valuePath: ["build"],
    required: [
      { path: ["ok"], type: "literal", value: true },
      { path: ["plugin"], type: "string" },
      { path: ["courseId"], type: "string" },
      { path: ["build"], type: "object" },
    ],
  },
} as const satisfies Readonly<Record<string, EducationResponseShape>>;

export type EducationResponseName = keyof typeof EDUCATION_RESPONSE_SHAPES;

export const EDUCATION_STATUS_FALLBACK_ZH_CN = "未知状态" as const;
export const EDUCATION_ERROR_FALLBACK_ZH_CN = EDUCATION_ERROR_LABELS_ZH_CN[EDUCATION_ERROR_CODE.UNKNOWN];

export const EDUCATION_BROWSER_CONTRACT = {
  version: EDUCATION_CONTRACT_VERSION,
  elementId: EDUCATION_BROWSER_CONTRACT_ELEMENT_ID,
  responses: EDUCATION_RESPONSE_SHAPES,
  errorCodes: EDUCATION_ERROR_CODES,
  errorLabelsZhCN: EDUCATION_ERROR_LABELS_ZH_CN,
  labelsZhCN: EDUCATION_LABELS_ZH_CN,
  statusFallbackZhCN: EDUCATION_STATUS_FALLBACK_ZH_CN,
  errorFallbackZhCN: EDUCATION_ERROR_FALLBACK_ZH_CN,
} as const;

export type EducationBrowserContract = typeof EDUCATION_BROWSER_CONTRACT;

export class EducationContractError extends Error {
  readonly code = EDUCATION_ERROR_CODE.CONTRACT_INVALID_RESPONSE;
  readonly responseName: string;
  readonly fieldPath: string;

  constructor(responseName: string, fieldPath: string, detail: string) {
    super(`教育响应契约校验失败（${responseName}.${fieldPath}）：${detail}`);
    this.name = "EducationContractError";
    this.responseName = responseName;
    this.fieldPath = fieldPath;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function valueAtPath(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const segment of path) {
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function matchesRequirement(value: unknown, requirement: EducationFieldRequirement): boolean {
  switch (requirement.type) {
    case "array":
      return Array.isArray(value);
    case "boolean":
      return typeof value === "boolean";
    case "literal":
      return value === requirement.value;
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "object":
      return isRecord(value);
    case "string":
      return typeof value === "string" && value.length > 0;
    default:
      return false;
  }
}

function requirementTypeText(requirement: EducationFieldRequirement): string {
  const labels: Readonly<Record<EducationFieldType, string>> = {
    array: "数组",
    boolean: "布尔值",
    literal: "约定值",
    number: "数字",
    object: "对象",
    string: "非空文本",
  };
  return labels[requirement.type];
}

function responseShape(responseName: string): EducationResponseShape {
  const shape = (EDUCATION_RESPONSE_SHAPES as Readonly<Record<string, EducationResponseShape>>)[responseName];
  if (!shape) {
    throw new EducationContractError(responseName, "响应类型", "没有登记这个响应类型");
  }
  return shape;
}

export function parseEducationResponse(
  responseName: EducationResponseName,
  payload: unknown,
): Record<string, unknown> {
  const shape = responseShape(responseName);
  if (!isRecord(payload)) {
    throw new EducationContractError(responseName, "响应", "应为对象");
  }
  for (const requirement of shape.required) {
    const value = valueAtPath(payload, requirement.path);
    if (!matchesRequirement(value, requirement)) {
      throw new EducationContractError(
        responseName,
        requirement.path.join("."),
        `应为${requirementTypeText(requirement)}`,
      );
    }
  }
  return payload;
}

export function parseEducationCollection<T = unknown>(
  responseName: EducationResponseName,
  payload: unknown,
): T[] {
  const shape = responseShape(responseName);
  if (!shape.collectionPath) {
    throw new EducationContractError(responseName, "集合", "这个响应没有登记集合字段");
  }
  const parsed = parseEducationResponse(responseName, payload);
  return valueAtPath(parsed, shape.collectionPath) as T[];
}

export function parseEducationValue<T = unknown>(
  responseName: EducationResponseName,
  payload: unknown,
): T {
  const shape = responseShape(responseName);
  if (!shape.valuePath) {
    throw new EducationContractError(responseName, "值", "这个响应没有登记值字段");
  }
  const parsed = parseEducationResponse(responseName, payload);
  return valueAtPath(parsed, shape.valuePath) as T;
}

const EDUCATION_ERROR_CODE_SET: ReadonlySet<string> = new Set(EDUCATION_ERROR_CODES);

export function isEducationErrorCode(value: unknown): value is EducationErrorCode {
  return typeof value === "string" && EDUCATION_ERROR_CODE_SET.has(value);
}

export function readEducationErrorCode(body: unknown): EducationErrorCode {
  if (isEducationErrorCode(body)) return body;
  if (!isRecord(body)) return EDUCATION_ERROR_CODE.UNKNOWN;

  const nestedError = body.error;
  if (isRecord(nestedError) && isEducationErrorCode(nestedError.code)) {
    return nestedError.code;
  }
  if (isEducationErrorCode(body.code)) return body.code;
  if (isEducationErrorCode(nestedError)) return nestedError;
  return EDUCATION_ERROR_CODE.UNKNOWN;
}

export function educationErrorText(body: unknown): string {
  return EDUCATION_ERROR_LABELS_ZH_CN[readEducationErrorCode(body)]
    ?? EDUCATION_ERROR_FALLBACK_ZH_CN;
}

export function educationStatusText(value: unknown): string {
  if (typeof value !== "string") return EDUCATION_STATUS_FALLBACK_ZH_CN;
  const labels = EDUCATION_LABELS_ZH_CN.status as Readonly<Record<string, string>>;
  return labels[value] ?? EDUCATION_STATUS_FALLBACK_ZH_CN;
}

export function educationLabelText(
  group: EducationLabelGroup,
  value: unknown,
  fallback: string = EDUCATION_STATUS_FALLBACK_ZH_CN,
): string {
  if (typeof value !== "string") return fallback;
  const labels = EDUCATION_LABELS_ZH_CN[group] as Readonly<Record<string, string>>;
  return labels[value] ?? fallback;
}
