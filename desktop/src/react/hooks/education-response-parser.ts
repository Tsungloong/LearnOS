import {
  EducationContractError,
  educationLabelText,
  parseEducationCollection,
  parseEducationResponse,
  parseEducationValue,
  type EducationAssessmentResponse,
  type EducationCourseBuildResponse,
  type EducationCourseDetailResponse,
  type EducationCourseListResponse,
  type EducationItemsResponse,
  type EducationProfileResponse,
  type EducationReflectionResponse,
  type EducationResponseName,
  type EducationSidecarResponse,
  type EducationSidecarState,
} from '../../../../shared/education-contract';

export type EducationRecord = Record<string, unknown>;

export interface LearningProfileViewModel extends EducationRecord {
  studentId: string;
}

export type SidecarThresholdLevel = 'observe' | 'suggest' | 'ask_to_apply' | 'apply_once';

export interface EducationSidecarEvent extends EducationRecord {
  id: string;
  type: string;
  createdAt: string;
  triggerSource: string;
  summary: string;
  reasons: string[];
  threshold: {
    level: SidecarThresholdLevel;
    passed: boolean;
    testMode: boolean;
  };
}

export interface SidecarObservationViewModel extends EducationSidecarEvent {
  role: string;
  text: string;
  trigger: string;
  triggerLabel: string;
  typeLabel: string;
  thresholdLabel: string;
}

export interface CourseMaterialViewModel {
  path: string;
  title: string;
  summary: string;
}

export interface CourseSpaceViewModel {
  id: string;
  title: string;
  files: CourseMaterialViewModel[];
}

function isRecord(value: unknown): value is EducationRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function contractError(responseName: EducationResponseName, fieldPath: string, detail: string): never {
  throw new EducationContractError(responseName, fieldPath, detail);
}

function requireRecord(
  responseName: EducationResponseName,
  fieldPath: string,
  value: unknown,
): EducationRecord {
  return isRecord(value)
    ? value
    : contractError(responseName, fieldPath, '应为对象');
}

function requireString(
  responseName: EducationResponseName,
  fieldPath: string,
  value: unknown,
): string {
  return typeof value === 'string' && value.length > 0
    ? value
    : contractError(responseName, fieldPath, '应为非空文本');
}

function requireBoolean(
  responseName: EducationResponseName,
  fieldPath: string,
  value: unknown,
): boolean {
  return typeof value === 'boolean'
    ? value
    : contractError(responseName, fieldPath, '应为布尔值');
}

function requireStringArray(
  responseName: EducationResponseName,
  fieldPath: string,
  value: unknown,
): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    return contractError(responseName, fieldPath, '应为文本数组');
  }
  return value;
}

function parseItemsResponse<T>(
  responseName: 'paths' | 'resourcePacks',
  payload: unknown,
): EducationItemsResponse<T> {
  const parsed = parseEducationResponse(responseName, payload);
  parseEducationCollection<T>(responseName, parsed);
  return parsed as unknown as EducationItemsResponse<T>;
}

export function parseEducationProfileResponse<TProfile extends object = EducationRecord>(
  payload: unknown,
): EducationProfileResponse<TProfile> {
  const parsed = parseEducationResponse('profile', payload);
  parseEducationValue<TProfile>('profile', parsed);
  return parsed as unknown as EducationProfileResponse<TProfile>;
}

export function toLearningProfileViewModel(
  response: EducationProfileResponse<EducationRecord>,
): LearningProfileViewModel {
  return { ...response.profile, studentId: response.studentId };
}

export function parseEducationPathsResponse<TItem = unknown>(
  payload: unknown,
): EducationItemsResponse<TItem> {
  return parseItemsResponse<TItem>('paths', payload);
}

export function parseEducationAssessmentsResponse<TItem = unknown, TResourcePack = unknown>(
  payload: unknown,
): EducationAssessmentResponse<TItem, TResourcePack> {
  const parsed = parseEducationResponse('assessments', payload);
  parseEducationCollection<TItem>('assessments', parsed);
  return parsed as unknown as EducationAssessmentResponse<TItem, TResourcePack>;
}

export function parseEducationResourcePacksResponse<TItem = unknown>(
  payload: unknown,
): EducationItemsResponse<TItem> {
  return parseItemsResponse<TItem>('resourcePacks', payload);
}

function parseSidecarEvent(value: unknown, index: number): EducationSidecarEvent {
  const basePath = `state.events.${index}`;
  const event = requireRecord('sidecar', basePath, value);
  const threshold = requireRecord('sidecar', `${basePath}.threshold`, event.threshold);
  const level = requireString('sidecar', `${basePath}.threshold.level`, threshold.level);
  if (level !== 'observe' && level !== 'suggest' && level !== 'ask_to_apply' && level !== 'apply_once') {
    return contractError('sidecar', `${basePath}.threshold.level`, '不是支持的阈值层级');
  }
  return {
    ...event,
    id: requireString('sidecar', `${basePath}.id`, event.id),
    type: requireString('sidecar', `${basePath}.type`, event.type),
    createdAt: requireString('sidecar', `${basePath}.createdAt`, event.createdAt),
    triggerSource: requireString('sidecar', `${basePath}.triggerSource`, event.triggerSource),
    summary: requireString('sidecar', `${basePath}.summary`, event.summary),
    reasons: requireStringArray('sidecar', `${basePath}.reasons`, event.reasons),
    threshold: {
      level,
      passed: requireBoolean('sidecar', `${basePath}.threshold.passed`, threshold.passed),
      testMode: requireBoolean('sidecar', `${basePath}.threshold.testMode`, threshold.testMode),
    },
  };
}

export function parseEducationSidecarEvents(payload: unknown): EducationSidecarEvent[] {
  return parseEducationCollection<unknown>('sidecar', payload)
    .map((event, index) => parseSidecarEvent(event, index));
}

export function parseEducationSidecarState(
  payload: unknown,
): EducationSidecarState<EducationSidecarEvent> {
  const state = parseEducationValue<EducationSidecarState<EducationSidecarEvent>>('sidecar', payload);
  parseEducationSidecarEvents(payload);
  return state;
}

export function parseEducationSidecarResponse(
  payload: unknown,
): EducationSidecarResponse<EducationSidecarState<EducationSidecarEvent>> {
  const parsed = parseEducationResponse('sidecar', payload);
  parseEducationSidecarState(parsed);
  return parsed as unknown as EducationSidecarResponse<EducationSidecarState<EducationSidecarEvent>>;
}

export function toSidecarObservationViewModel(
  event: EducationSidecarEvent,
): SidecarObservationViewModel {
  const typeLabel = educationLabelText('traceEventType', event.type);
  return {
    ...event,
    role: typeLabel,
    text: event.summary,
    trigger: event.triggerSource,
    triggerLabel: educationLabelText('triggerSource', event.triggerSource, '其他来源'),
    typeLabel,
    thresholdLabel: educationLabelText('traceLevel', event.threshold.level),
  };
}

export function toSidecarObservationViewModels(payload: unknown): SidecarObservationViewModel[] {
  return parseEducationSidecarEvents(payload).map(toSidecarObservationViewModel);
}

export function parseEducationReflectionResponse<TReflection extends object = EducationRecord>(
  payload: unknown,
): EducationReflectionResponse<TReflection> {
  const parsed = parseEducationResponse('reflection', payload);
  parseEducationValue<TReflection>('reflection', parsed);
  return parsed as unknown as EducationReflectionResponse<TReflection>;
}

export function parseEducationCourseListResponse<TCourse = unknown>(
  payload: unknown,
): EducationCourseListResponse<TCourse> {
  const parsed = parseEducationResponse('courseList', payload);
  parseEducationCollection<TCourse>('courseList', parsed);
  return parsed as unknown as EducationCourseListResponse<TCourse>;
}

export function parseEducationCourseDetailResponse<
  TCourse extends object = EducationRecord,
  TIndex extends object = EducationRecord,
>(payload: unknown): EducationCourseDetailResponse<TCourse, TIndex> {
  const parsed = parseEducationResponse('courseDetail', payload);
  parseEducationValue<TCourse>('courseDetail', parsed);
  return parsed as unknown as EducationCourseDetailResponse<TCourse, TIndex>;
}

export function parseEducationCourseBuildResponse<TBuild extends object = EducationRecord>(
  payload: unknown,
): EducationCourseBuildResponse<TBuild> {
  const parsed = parseEducationResponse('courseBuild', payload);
  parseEducationValue<TBuild>('courseBuild', parsed);
  return parsed as unknown as EducationCourseBuildResponse<TBuild>;
}

function courseMaterials(
  responseName: 'courseList' | 'courseDetail',
  indexValue: unknown,
  fieldPath: string,
): CourseMaterialViewModel[] {
  if (indexValue === undefined || indexValue === null) return [];
  const index = requireRecord(responseName, fieldPath, indexValue);
  if (!Array.isArray(index.files)) {
    return contractError(responseName, `${fieldPath}.files`, '应为数组');
  }
  return index.files.map((value, fileIndex) => {
    const path = `${fieldPath}.files.${fileIndex}`;
    const file = requireRecord(responseName, path, value);
    const noteSummary = file.noteSummary;
    if (noteSummary !== null && noteSummary !== undefined && typeof noteSummary !== 'string') {
      return contractError(responseName, `${path}.noteSummary`, '应为文本或空值');
    }
    return {
      path: requireString(responseName, `${path}.path`, file.path),
      title: requireString(responseName, `${path}.title`, file.title),
      summary: typeof noteSummary === 'string' ? noteSummary : '',
    };
  });
}

export function toCourseSpaceViewModels(payload: unknown): CourseSpaceViewModel[] {
  const courses = parseEducationCollection<unknown>('courseList', payload);
  return courses.map((value, index) => {
    const fieldPath = `courses.${index}`;
    const course = requireRecord('courseList', fieldPath, value);
    return {
      id: requireString('courseList', `${fieldPath}.courseId`, course.courseId),
      title: requireString('courseList', `${fieldPath}.title`, course.title),
      files: courseMaterials('courseList', course.indexSnapshot, `${fieldPath}.indexSnapshot`),
    };
  });
}

export function toCourseSpaceViewModel(payload: unknown): CourseSpaceViewModel {
  const response = parseEducationCourseDetailResponse(payload);
  const course = requireRecord('courseDetail', 'course', response.course);
  return {
    id: requireString('courseDetail', 'course.courseId', course.courseId),
    title: requireString('courseDetail', 'course.title', course.title),
    files: courseMaterials('courseDetail', response.index, 'index'),
  };
}
