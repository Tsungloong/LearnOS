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
    set((s) => ({
      eduSources: sources,
      // 清理已消失来源的选中态
      selectedSourceIds: s.selectedSourceIds.filter((id) =>
        sources.some((src) => src.sourceId === id),
      ),
    })),
  upsertEduSource: (source) =>
    set((s) => {
      const exists = s.eduSources.some((src) => src.sourceId === source.sourceId);
      return {
        eduSources: exists
          ? s.eduSources.map((src) => (src.sourceId === source.sourceId ? source : src))
          : [...s.eduSources, source],
        // 新来源默认选中（加入对话上下文）
        selectedSourceIds: exists
          ? s.selectedSourceIds
          : [...s.selectedSourceIds, source.sourceId],
      };
    }),
  removeEduSource: (sourceId) =>
    set((s) => ({
      eduSources: s.eduSources.filter((src) => src.sourceId !== sourceId),
      selectedSourceIds: s.selectedSourceIds.filter((id) => id !== sourceId),
      activeSourceId: s.activeSourceId === sourceId ? null : s.activeSourceId,
      lastTurnRefs: s.lastTurnRefs.filter((ref) => ref.sourceId !== sourceId),
    })),
  toggleSelectedSource: (sourceId) =>
    set((s) => ({
      selectedSourceIds: s.selectedSourceIds.includes(sourceId)
        ? s.selectedSourceIds.filter((id) => id !== sourceId)
        : [...s.selectedSourceIds, sourceId],
    })),
  setActiveSource: (sourceId) => set({ activeSourceId: sourceId }),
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
