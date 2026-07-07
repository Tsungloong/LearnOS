// LearnOS 教育 API hooks — 消费 education-core HTTP routes
// 端点契约：plugins/education-core/routes/* 与 shared/learnos-sources.ts
import { useCallback, useEffect } from 'react';
import { useStore } from '../stores';
import { hanaFetch } from './use-hana-fetch';
import type {
  CreateLearnOSSourceRequest,
  CreateLearnOSSourceResponse,
  DeleteLearnOSSourceResponse,
  ListLearnOSSourcesResponse,
  LearnOSSourceId,
  ReindexLearnOSSourceResponse,
  SearchLearnOSSourcesRequest,
  SearchLearnOSSourcesResponse,
} from '../../../../shared/learnos-sources';
import type {
  CreateLearnOSArtifactRequest,
  CreateLearnOSNoteRequest,
  LearnOSArtifact,
  LearnOSArtifactId,
  LearnOSNote,
  LearnOSNoteFolder,
  LearnOSNoteFolderId,
  LearnOSNoteId,
  ListLearnOSArtifactsResponse,
  ListLearnOSNotesResponse,
  UpdateLearnOSNoteRequest,
} from '../../../../shared/learnos-notes';

const EDU_BASE = '/api/plugins/education-core';

async function eduGet<T>(path: string): Promise<T> {
  const res = await hanaFetch(`${EDU_BASE}${path}`);
  return (await res.json()) as T;
}

async function eduPost<T>(path: string, body: unknown): Promise<T> {
  const res = await hanaFetch(`${EDU_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

async function eduPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await hanaFetch(`${EDU_BASE}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

async function eduDelete<T>(path: string): Promise<T> {
  const res = await hanaFetch(`${EDU_BASE}${path}`, { method: 'DELETE' });
  return (await res.json()) as T;
}

/** 低层 API 客户端（无 React 依赖，可在事件回调中直接使用） */
export const educationApi = {
  fetchProfile: (studentId = 'self') =>
    eduGet<{ studentId: string; profile: Record<string, unknown> }>(
      `/profile?studentId=${encodeURIComponent(studentId)}`,
    ),
  fetchPaths: (studentId = 'self') =>
    eduGet<{ studentId: string; items?: unknown[] }>(
      `/paths?studentId=${encodeURIComponent(studentId)}`,
    ),
  fetchAssessments: (studentId = 'self') =>
    eduGet<{ studentId: string; items?: unknown[] }>(
      `/assessments?studentId=${encodeURIComponent(studentId)}`,
    ),
  fetchResourcePacks: (studentId = 'self') =>
    eduGet<{ studentId: string; items?: unknown[] }>(
      `/resource-packs?studentId=${encodeURIComponent(studentId)}`,
    ),
  fetchSidecar: () => eduGet<Record<string, unknown>>('/sidecar'),
  fetchReflection: () => eduGet<Record<string, unknown>>('/reflection'),
  fetchCourseWorkspace: () => eduGet<Record<string, unknown>>('/course-workspace/courses'),
  generateStudioCard: (req: { kind: 'quiz' | 'analogy' | 'practical'; sourceIds: LearnOSSourceId[]; noteIds?: string[]; notes?: Array<{ noteId: string; title: string; content: string }> }) =>
    eduPost<{ ok: boolean; card?: { title: string; content: string; mermaid?: string }; error?: string; message?: string }>(
      '/studio-card',
      req,
    ),
  fetchTeacherTemplates: () =>
    eduGet<{
      ok: boolean;
      templates: Array<{ id: string; description: string; compatible: boolean }>;
    }>('/teacher-templates'),
  postLearnOSTurn: (body: Record<string, unknown>) =>
    eduPost<Record<string, unknown>>('/learnos/turn', body),

  // ── NotebookLM 式来源库（契约见 shared/learnos-sources.ts） ──
  listSources: (studentId = 'self') =>
    eduGet<ListLearnOSSourcesResponse>(`/sources?studentId=${encodeURIComponent(studentId)}`),
  createSource: (req: CreateLearnOSSourceRequest) =>
    eduPost<CreateLearnOSSourceResponse>('/sources', req),
  deleteSource: (sourceId: LearnOSSourceId, studentId = 'self') =>
    eduDelete<DeleteLearnOSSourceResponse>(
      `/sources/${encodeURIComponent(sourceId)}?studentId=${encodeURIComponent(studentId)}`,
    ),
  reindexSource: (sourceId: LearnOSSourceId, studentId = 'self') =>
    eduPost<ReindexLearnOSSourceResponse>(
      `/sources/${encodeURIComponent(sourceId)}/reindex`,
      { studentId },
    ),
  searchSources: (req: SearchLearnOSSourcesRequest) =>
    eduPost<SearchLearnOSSourcesResponse>('/sources/search', req),
  runDebate: (req: { studentId?: string; topic?: string; sourceIds: LearnOSSourceId[]; userStance?: string }) =>
    eduPost<{ ok: boolean; studentId?: string; artifact?: LearnOSArtifact; error?: string; message?: string }>(
      '/debate',
      req,
    ),

  listNotes: (studentId = 'self') =>
    eduGet<ListLearnOSNotesResponse>(`/notes?studentId=${encodeURIComponent(studentId)}`),
  createNote: (req: CreateLearnOSNoteRequest) =>
    eduPost<{ ok: true; studentId: string; note: LearnOSNote }>('/notes', req),
  updateNote: (noteId: LearnOSNoteId, req: UpdateLearnOSNoteRequest) =>
    eduPatch<{ ok: true; studentId: string; note: LearnOSNote }>(
      `/notes/${encodeURIComponent(noteId)}`,
      req,
    ),
  deleteNote: (noteId: LearnOSNoteId, studentId = 'self') =>
    eduDelete<{ ok: true; studentId: string; noteId: LearnOSNoteId; deleted: boolean }>(
      `/notes/${encodeURIComponent(noteId)}?studentId=${encodeURIComponent(studentId)}`,
    ),
  createFolder: (req: { studentId?: string; name: string; parentId?: LearnOSNoteFolderId | null }) =>
    eduPost<{ ok: true; studentId: string; folder: LearnOSNoteFolder }>('/note-folders', req),
  deleteFolder: (folderId: LearnOSNoteFolderId, studentId = 'self') =>
    eduDelete<{ ok: true; studentId: string; folderId: LearnOSNoteFolderId; deleted: boolean }>(
      `/note-folders/${encodeURIComponent(folderId)}?studentId=${encodeURIComponent(studentId)}`,
    ),
  listArtifacts: (studentId = 'self') =>
    eduGet<ListLearnOSArtifactsResponse>(`/artifacts?studentId=${encodeURIComponent(studentId)}`),
  createArtifact: (req: CreateLearnOSArtifactRequest) =>
    eduPost<{ ok: true; studentId: string; artifact: LearnOSArtifact }>('/artifacts', req),
  deleteArtifact: (artifactId: LearnOSArtifactId, studentId = 'self') =>
    eduDelete<{ ok: true; studentId: string; artifactId: LearnOSArtifactId; deleted: boolean }>(
      `/artifacts/${encodeURIComponent(artifactId)}?studentId=${encodeURIComponent(studentId)}`,
    ),
};

/** 把 File 上传为 session file 并注册为学习来源（拖拽/点选入口共用） */
export async function ingestFileAsSource(file: File): Promise<CreateLearnOSSourceResponse> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const sessionPath = useStore.getState().currentSessionPath || undefined;
  const uploadRes = await hanaFetch('/api/upload-blob', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: file.name,
      base64Data,
      mimeType: file.type || 'application/octet-stream',
      ...(sessionPath ? { sessionPath } : {}),
    }),
  });
  const uploadData = await uploadRes.json();
  const upload = uploadData?.uploads?.[0];
  if (!upload?.fileId) {
    throw new Error(`ingestFileAsSource: upload failed for ${file.name}`);
  }

  return educationApi.createSource({
    title: file.name,
    input: {
      kind: 'session_file',
      sessionFileId: upload.fileId,
      ...(sessionPath ? { sessionPath } : {}),
    },
    parseNow: true,
  });
}

/** 教育数据装载 hook：挂载时拉取画像/路径/旁注/来源，暴露 refresh */
export function useEducationData(studentId = 'self') {
  const setLearningProfile = useStore((s) => s.setLearningProfile);
  const setLearningPaths = useStore((s) => s.setLearningPaths);
  const setSidecarObservations = useStore((s) => s.setSidecarObservations);
  const setEduSources = useStore((s) => s.setEduSources);
  const setEducationFetchState = useStore((s) => s.setEducationFetchState);

  const refresh = useCallback(async () => {
    setEducationFetchState('loading');
    try {
      const [profileRes, pathsRes, sidecarRes, sourcesRes, notesRes, artifactsRes, assessmentsRes, courseWorkspaceRes] = await Promise.allSettled([
        educationApi.fetchProfile(studentId),
        educationApi.fetchPaths(studentId),
        educationApi.fetchSidecar(),
        educationApi.listSources(studentId),
        educationApi.listNotes(studentId),
        educationApi.listArtifacts(studentId),
        educationApi.fetchAssessments(studentId),
        educationApi.fetchCourseWorkspace(),
      ]);

      if (profileRes.status === 'fulfilled') {
        setLearningProfile({ studentId, ...(profileRes.value.profile as object) });
      }
      if (pathsRes.status === 'fulfilled') {
        setLearningPaths(pathsRes.value.items ?? []);
      }
      if (sidecarRes.status === 'fulfilled') {
        const state = (sidecarRes.value as { state?: { events?: unknown[] } }).state;
        const observations = state?.events;
        setSidecarObservations(
          Array.isArray(observations) ? (observations as import('../stores/education-slice').SidecarObservation[]) : [],
        );
      }
      if (sourcesRes.status === 'fulfilled') {
        setEduSources(sourcesRes.value.items ?? []);
      }
      if (notesRes.status === 'fulfilled') {
        useStore.getState().setNotes(notesRes.value.notes ?? []);
        useStore.getState().setNoteFolders(notesRes.value.folders ?? []);
      }
      if (artifactsRes.status === 'fulfilled') {
        useStore.getState().setArtifacts(artifactsRes.value.items ?? []);
      }
      if (assessmentsRes.status === 'fulfilled') {
        useStore.getState().setAssessments(assessmentsRes.value.items ?? []);
      }
      if (courseWorkspaceRes.status === 'fulfilled') {
        useStore.getState().setCourseWorkspace(courseWorkspaceRes.value);
      }

      const failures = [profileRes, pathsRes, sidecarRes, sourcesRes, notesRes, artifactsRes].filter(
        (r) => r.status === 'rejected',
      );
      setEducationFetchState(
        failures.length === 6 ? 'error' : 'ready',
        failures.length > 0 ? String((failures[0] as PromiseRejectedResult).reason) : null,
      );
    } catch (error) {
      setEducationFetchState('error', error instanceof Error ? error.message : String(error));
    }
  }, [studentId, setLearningProfile, setLearningPaths, setSidecarObservations, setEduSources, setEducationFetchState]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { refresh };
}
