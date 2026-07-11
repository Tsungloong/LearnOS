// LearnOS 教育 API hooks — 消费 education-core HTTP routes
// 端点契约：plugins/education-core/routes/* 与 shared/learnos-sources.ts
import { useCallback, useEffect, useRef } from 'react';
import { useStore } from '../stores';
import {
  parseEducationAssessmentsResponse,
  parseEducationCourseListResponse,
  parseEducationPathsResponse,
  parseEducationProfileResponse,
  parseEducationReflectionResponse,
  parseEducationResourcePacksResponse,
  parseEducationSidecarResponse,
  toLearningProfileViewModel,
  toSidecarObservationViewModels,
} from './education-response-parser';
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
import {
  educationErrorText,
  readEducationErrorCode,
  type EducationErrorCode,
} from '../../../../shared/education-contract';

const EDU_BASE = '/api/plugins/education-core';

export class EducationApiError extends Error {
  readonly code: EducationErrorCode;
  readonly status: number;
  readonly body: unknown;

  constructor(body: unknown, status: number) {
    super(educationErrorText(body));
    this.name = 'EducationApiError';
    this.code = readEducationErrorCode(body);
    this.status = status;
    this.body = body;
  }
}

export function toEducationApiError(body: unknown, status = 0): EducationApiError {
  return new EducationApiError(body, status);
}

async function eduGetJson(path: string): Promise<unknown> {
  const res = await hanaFetch(`${EDU_BASE}${path}`, { throwOnHttpError: false });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) throw toEducationApiError(body, res.status);
  return body;
}

async function eduGet<T>(path: string): Promise<T> {
  return (await eduGetJson(path)) as T;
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
  fetchProfile: async (studentId = 'self') =>
    parseEducationProfileResponse<Record<string, unknown>>(
      await eduGetJson(`/profile?studentId=${encodeURIComponent(studentId)}`),
    ),
  fetchPaths: async (studentId = 'self') =>
    parseEducationPathsResponse(
      await eduGetJson(`/paths?studentId=${encodeURIComponent(studentId)}`),
    ),
  fetchAssessments: async (studentId = 'self') =>
    parseEducationAssessmentsResponse(
      await eduGetJson(`/assessments?studentId=${encodeURIComponent(studentId)}`),
    ),
  fetchResourcePacks: async (studentId = 'self') =>
    parseEducationResourcePacksResponse(
      await eduGetJson(`/resource-packs?studentId=${encodeURIComponent(studentId)}`),
    ),
  fetchSidecar: async (studentId = 'self') =>
    parseEducationSidecarResponse(
      await eduGetJson(`/sidecar?studentId=${encodeURIComponent(studentId)}`),
    ),
  fetchReflection: async () =>
    parseEducationReflectionResponse(
      await eduGetJson('/reflection'),
    ),
  fetchCourseWorkspace: async () =>
    parseEducationCourseListResponse<Record<string, unknown>>(
      await eduGetJson('/course-workspace/courses'),
    ),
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
  const requestSequence = useRef(0);
  const connected = useStore((s) => s.connected);
  const setLearningProfile = useStore((s) => s.setLearningProfile);
  const setLearningPaths = useStore((s) => s.setLearningPaths);
  const setAssessments = useStore((s) => s.setAssessments);
  const setSidecarObservations = useStore((s) => s.setSidecarObservations);
  const setResourcePacks = useStore((s) => s.setResourcePacks);
  const setCourseWorkspace = useStore((s) => s.setCourseWorkspace);
  const setEduSources = useStore((s) => s.setEduSources);
  const setNotes = useStore((s) => s.setNotes);
  const setNoteFolders = useStore((s) => s.setNoteFolders);
  const setArtifacts = useStore((s) => s.setArtifacts);
  const setEducationFetchState = useStore((s) => s.setEducationFetchState);

  const refresh = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setEducationFetchState('loading');
    try {
      const results = await Promise.allSettled([
        educationApi.fetchProfile(studentId),
        educationApi.fetchPaths(studentId),
        educationApi.fetchSidecar(studentId),
        educationApi.listSources(studentId),
        educationApi.listNotes(studentId),
        educationApi.listArtifacts(studentId),
        educationApi.fetchAssessments(studentId),
        educationApi.fetchResourcePacks(studentId),
        educationApi.fetchCourseWorkspace(),
      ]);
      const [
        profileRes,
        pathsRes,
        sidecarRes,
        sourcesRes,
        notesRes,
        artifactsRes,
        assessmentsRes,
        resourcePacksRes,
        courseWorkspaceRes,
      ] = results;

      if (requestId !== requestSequence.current) return;

      if (profileRes.status === 'fulfilled') {
        setLearningProfile(toLearningProfileViewModel(profileRes.value));
      }
      if (pathsRes.status === 'fulfilled') {
        setLearningPaths(pathsRes.value.items);
      }
      if (sidecarRes.status === 'fulfilled') {
        setSidecarObservations(toSidecarObservationViewModels(sidecarRes.value));
      }
      if (sourcesRes.status === 'fulfilled') {
        setEduSources(sourcesRes.value.items ?? []);
      }
      if (notesRes.status === 'fulfilled') {
        setNotes(notesRes.value.notes ?? []);
        setNoteFolders(notesRes.value.folders ?? []);
      }
      if (artifactsRes.status === 'fulfilled') {
        setArtifacts(artifactsRes.value.items ?? []);
      }
      if (assessmentsRes.status === 'fulfilled') {
        setAssessments(assessmentsRes.value.items);
      }
      if (resourcePacksRes.status === 'fulfilled') {
        setResourcePacks(resourcePacksRes.value.items);
      }
      if (courseWorkspaceRes.status === 'fulfilled') {
        setCourseWorkspace(courseWorkspaceRes.value);
      }

      const failures = results.filter((result) => result.status === 'rejected');
      setEducationFetchState(
        failures.length === 0
          ? 'ready'
          : failures.length === results.length
            ? 'error'
            : 'partial',
        failures.length > 0 ? String((failures[0] as PromiseRejectedResult).reason) : null,
      );
    } catch (error) {
      if (requestId !== requestSequence.current) return;
      setEducationFetchState('error', error instanceof Error ? error.message : String(error));
    }
  }, [
    studentId,
    setLearningProfile,
    setLearningPaths,
    setAssessments,
    setSidecarObservations,
    setResourcePacks,
    setCourseWorkspace,
    setEduSources,
    setNotes,
    setNoteFolders,
    setArtifacts,
    setEducationFetchState,
  ]);

  useEffect(() => {
    if (!connected) return;
    void refresh();
    return () => {
      requestSequence.current += 1;
    };
  }, [connected, refresh]);

  return { refresh };
}
