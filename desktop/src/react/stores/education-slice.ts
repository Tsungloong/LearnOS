// LearnOS 教育状态 slice — 消费 education-core HTTP API
// 契约见 shared/learnos-sources.ts（sources 部分）与 plugins/education-core/routes/*
import type {
  LearnOSSourceMetadata,
  LearnOSSourceId,
  LearnOSSourceRef,
} from '../../../../shared/learnos-sources';
import type {
  LearnOSArtifact,
  LearnOSArtifactId,
  LearnOSNote,
  LearnOSNoteFolder,
  LearnOSNoteFolderId,
  LearnOSNoteId,
} from '../../../../shared/learnos-notes';
import type { EducationCourseListResponse } from '../../../../shared/education-contract';
import type { SidecarObservationViewModel } from '../hooks/education-response-parser';

const SELECTED_SOURCE_IDS_STORAGE_KEY = 'learnos-selected-source-ids-v1';

function uniqueSourceIds(sourceIds: LearnOSSourceId[]): LearnOSSourceId[] {
  return [...new Set(sourceIds)];
}

function readPersistedSelectedSourceIds(): LearnOSSourceId[] | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SELECTED_SOURCE_IDS_STORAGE_KEY);
    if (raw === null) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return uniqueSourceIds(parsed.filter((value): value is LearnOSSourceId => (
      typeof value === 'string' && value.length > 0
    )));
  } catch {
    return null;
  }
}

function persistSelectedSourceIds(sourceIds: LearnOSSourceId[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      SELECTED_SOURCE_IDS_STORAGE_KEY,
      JSON.stringify(uniqueSourceIds(sourceIds)),
    );
  } catch {
    // Storage can be unavailable in SSR, tests, or privacy-restricted browser contexts.
  }
}

function readySourceSelection(
  sources: LearnOSSourceMetadata[],
  sourceIds: LearnOSSourceId[],
): LearnOSSourceId[] {
  const readySourceIds = new Set(
    sources.filter((source) => source.status === 'ready').map((source) => source.sourceId),
  );
  return uniqueSourceIds(sourceIds).filter((sourceId) => readySourceIds.has(sourceId));
}

function defaultReadySourceSelection(sources: LearnOSSourceMetadata[]): LearnOSSourceId[] {
  const readySources = sources.filter((source) => source.status === 'ready');
  if (readySources.length === 0) return [];

  const newest = readySources.reduce((current, source) => {
    const currentUpdatedAt = Date.parse(current.updatedAt);
    const sourceUpdatedAt = Date.parse(source.updatedAt);
    const currentTimestamp = Number.isNaN(currentUpdatedAt) ? Number.NEGATIVE_INFINITY : currentUpdatedAt;
    const sourceTimestamp = Number.isNaN(sourceUpdatedAt) ? Number.NEGATIVE_INFINITY : sourceUpdatedAt;

    if (sourceTimestamp !== currentTimestamp) {
      return sourceTimestamp > currentTimestamp ? source : current;
    }
    return source.sourceId < current.sourceId ? source : current;
  });

  return [newest.sourceId];
}

export type EducationFetchState = 'idle' | 'loading' | 'ready' | 'partial' | 'error';

export interface LearningProfileView {
  studentId: string;
  dimensions?: Record<string, unknown>;
  [key: string]: unknown;
}

export type SidecarObservation = SidecarObservationViewModel;
export type CourseWorkspaceView = EducationCourseListResponse<Record<string, unknown>>;

export interface EducationSlice {
  // 数据
  learningProfile: LearningProfileView | null;
  learningPaths: unknown[];
  assessments: unknown[];
  sidecarObservations: SidecarObservation[];
  resourcePacks: unknown[];
  courseWorkspace: CourseWorkspaceView | null;
  activeSpace: string;

  // NotebookLM 式来源库
  eduSources: LearnOSSourceMetadata[];
  selectedSourceIds: LearnOSSourceId[];
  activeSourceId: LearnOSSourceId | null;
  activeSourceRef: LearnOSSourceRef | null;
  lastTurnRefs: LearnOSSourceRef[];
  notes: LearnOSNote[];
  noteFolders: LearnOSNoteFolder[];
  artifacts: LearnOSArtifact[];

  // 状态
  educationFetchState: EducationFetchState;
  educationError: string | null;

  // actions
  setLearningProfile: (profile: LearningProfileView | null) => void;
  setLearningPaths: (paths: unknown[]) => void;
  setAssessments: (assessments: unknown[]) => void;
  setSidecarObservations: (observations: SidecarObservation[]) => void;
  setResourcePacks: (packs: unknown[]) => void;
  setCourseWorkspace: (workspace: CourseWorkspaceView | null) => void;
  setActiveSpace: (space: string) => void;
  setEduSources: (sources: LearnOSSourceMetadata[]) => void;
  upsertEduSource: (source: LearnOSSourceMetadata) => void;
  removeEduSource: (sourceId: LearnOSSourceId) => void;
  toggleSelectedSource: (sourceId: LearnOSSourceId) => void;
  setActiveSource: (sourceId: LearnOSSourceId | null) => void;
  setActiveCitation: (ref: LearnOSSourceRef) => void;
  setLastTurnRefs: (refs: LearnOSSourceRef[]) => void;
  setNotes: (notes: LearnOSNote[]) => void;
  upsertNote: (note: LearnOSNote) => void;
  removeNote: (noteId: LearnOSNoteId) => void;
  setNoteFolders: (folders: LearnOSNoteFolder[]) => void;
  removeNoteFolder: (folderId: LearnOSNoteFolderId) => void;
  setArtifacts: (artifacts: LearnOSArtifact[]) => void;
  upsertArtifact: (artifact: LearnOSArtifact) => void;
  removeArtifact: (artifactId: LearnOSArtifactId) => void;
  setEducationFetchState: (state: EducationFetchState, error?: string | null) => void;
}

export const createEducationSlice = (
  set: (partial: Partial<EducationSlice> | ((s: EducationSlice) => Partial<EducationSlice>)) => void,
): EducationSlice => ({
  learningProfile: null,
  learningPaths: [],
  assessments: [],
  sidecarObservations: [],
  resourcePacks: [],
  courseWorkspace: null,
  activeSpace: 'library',

  eduSources: [],
  selectedSourceIds: [],
  activeSourceId: null,
  activeSourceRef: null,
  lastTurnRefs: [],
  notes: [],
  noteFolders: [],
  artifacts: [],

  educationFetchState: 'idle',
  educationError: null,

  setLearningProfile: (profile) => set({ learningProfile: profile }),
  setLearningPaths: (paths) => set({ learningPaths: paths }),
  setAssessments: (assessments) => set({ assessments }),
  setSidecarObservations: (observations) => set({ sidecarObservations: observations }),
  setResourcePacks: (packs) => set({ resourcePacks: packs }),
  setCourseWorkspace: (workspace) => set({ courseWorkspace: workspace }),
  setActiveSpace: (space) => set({ activeSpace: space }),

  setEduSources: (sources) =>
    set((s) => {
      const currentSelection = readySourceSelection(sources, s.selectedSourceIds);
      const persistedSelection = currentSelection.length === 0
        ? readPersistedSelectedSourceIds()
        : null;
      const selectedSourceIds = currentSelection.length > 0
        ? currentSelection
        : persistedSelection === null
          ? defaultReadySourceSelection(sources)
          : readySourceSelection(sources, persistedSelection);

      // Keep "no record yet" distinct from an explicit persisted empty selection.
      // This lets a later ready-only reload still choose its single default.
      if (selectedSourceIds.length > 0 || currentSelection.length > 0 || persistedSelection !== null) {
        persistSelectedSourceIds(selectedSourceIds);
      }
      return { eduSources: sources, selectedSourceIds };
    }),
  upsertEduSource: (source) =>
    set((s) => {
      const previousSource = s.eduSources.find((item) => item.sourceId === source.sourceId);
      const eduSources = previousSource
        ? s.eduSources.map((item) => (item.sourceId === source.sourceId ? source : item))
        : [...s.eduSources, source];
      let selectedSourceIds = readySourceSelection(eduSources, s.selectedSourceIds);
      const becameReady = source.status === 'ready' && previousSource?.status !== 'ready';
      if (becameReady && !selectedSourceIds.includes(source.sourceId)) {
        selectedSourceIds = [...selectedSourceIds, source.sourceId];
      }

      persistSelectedSourceIds(selectedSourceIds);
      return {
        eduSources,
        selectedSourceIds,
      };
    }),
  removeEduSource: (sourceId) =>
    set((s) => {
      const selectedSourceIds = s.selectedSourceIds.filter((id) => id !== sourceId);
      persistSelectedSourceIds(selectedSourceIds);
      return {
        eduSources: s.eduSources.filter((src) => src.sourceId !== sourceId),
        selectedSourceIds,
        activeSourceId: s.activeSourceId === sourceId ? null : s.activeSourceId,
        activeSourceRef: s.activeSourceRef?.sourceId === sourceId ? null : s.activeSourceRef,
        lastTurnRefs: s.lastTurnRefs.filter((ref) => ref.sourceId !== sourceId),
      };
    }),
  toggleSelectedSource: (sourceId) =>
    set((s) => {
      const isReady = s.eduSources.some((source) => (
        source.sourceId === sourceId && source.status === 'ready'
      ));
      const toggledSourceIds = isReady && !s.selectedSourceIds.includes(sourceId)
        ? [...s.selectedSourceIds, sourceId]
        : s.selectedSourceIds.filter((id) => id !== sourceId);
      const selectedSourceIds = readySourceSelection(s.eduSources, toggledSourceIds);

      persistSelectedSourceIds(selectedSourceIds);
      return { selectedSourceIds };
    }),
  setActiveSource: (sourceId) => set({ activeSourceId: sourceId, activeSourceRef: null }),
  setActiveCitation: (ref) => set({ activeSourceId: ref.sourceId, activeSourceRef: ref }),
  setLastTurnRefs: (refs) => set({ lastTurnRefs: refs }),
  setNotes: (notes) => set({ notes }),
  upsertNote: (note) =>
    set((s) => ({
      notes: s.notes.some((item) => item.noteId === note.noteId)
        ? s.notes.map((item) => (item.noteId === note.noteId ? note : item))
        : [note, ...s.notes],
    })),
  removeNote: (noteId) =>
    set((s) => ({ notes: s.notes.filter((note) => note.noteId !== noteId) })),
  setNoteFolders: (folders) => set({ noteFolders: folders }),
  removeNoteFolder: (folderId) =>
    set((s) => ({
      noteFolders: s.noteFolders.filter((folder) => folder.folderId !== folderId),
      notes: s.notes.map((note) => note.folderId === folderId ? { ...note, folderId: null } : note),
    })),
  setArtifacts: (artifacts) => set({ artifacts }),
  upsertArtifact: (artifact) =>
    set((s) => ({
      artifacts: s.artifacts.some((item) => item.artifactId === artifact.artifactId)
        ? s.artifacts.map((item) => (item.artifactId === artifact.artifactId ? artifact : item))
        : [artifact, ...s.artifacts],
    })),
  removeArtifact: (artifactId) =>
    set((s) => ({ artifacts: s.artifacts.filter((artifact) => artifact.artifactId !== artifactId) })),
  setEducationFetchState: (state, error = null) =>
    set({ educationFetchState: state, educationError: error }),
});
