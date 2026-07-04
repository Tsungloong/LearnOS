// LearnOS 笔记与产出库契约 — P1 持久化三件套的单一事实源
// 存储: {ctx.dataDir}/students/{studentId}/notes|artifacts/（文件型，atomicWrite，同 sources registry 模式）
// 由主管（Fable 5）定稿；前后端实现必须与本文件一致，不得私改契约。

export type LearnOSNoteId = string; // note_[a-f0-9]{16,32}
export type LearnOSNoteFolderId = string; // nf_[a-f0-9]{16,32}
export type LearnOSArtifactId = string; // art_[a-f0-9]{16,32}

// ── Notes（对标 Reviva notes/note_folders，学生创造物） ──

export type LearnOSNoteType = 'general' | 'quiz' | 'analogy' | 'practical';

export interface LearnOSNoteFolder {
  schemaVersion: 1;
  folderId: LearnOSNoteFolderId;
  studentId: string;
  name: string;
  parentId: LearnOSNoteFolderId | null;
  createdAt: string;
  updatedAt: string;
}

export interface LearnOSNote {
  schemaVersion: 1;
  noteId: LearnOSNoteId;
  studentId: string;
  folderId: LearnOSNoteFolderId | null;
  title: string;
  content: string;
  type: LearnOSNoteType;
  tag?: string;
  mermaid?: string;
  // 溯源：笔记可关联来源 chunk（与 sources 契约打通）
  sourceRefs?: import('./learnos-sources').LearnOSSourceRef[];
  createdAt: string;
  updatedAt: string;
}

// ── Artifacts（对标 Reviva artifacts/outputs，模型产出） ──

export type LearnOSArtifactKind = 'summary' | 'quiz_set' | 'debate' | 'analogy_map' | 'podcast_script';

export interface LearnOSArtifact {
  schemaVersion: 1;
  artifactId: LearnOSArtifactId;
  studentId: string;
  kind: LearnOSArtifactKind;
  title: string;
  /** 结构化载荷，按 kind 各自约定；debate 为 {rounds:[{role,text}]} */
  payload: Record<string, unknown>;
  sourceIds?: string[];
  sourceRefs?: import('./learnos-sources').LearnOSSourceRef[];
  createdAt: string;
}

// ── API 请求/响应 ──

export interface CreateLearnOSNoteRequest {
  studentId?: string;
  title: string;
  content: string;
  type?: LearnOSNoteType;
  folderId?: LearnOSNoteFolderId | null;
  tag?: string;
  mermaid?: string;
  sourceRefs?: import('./learnos-sources').LearnOSSourceRef[];
}

export interface UpdateLearnOSNoteRequest {
  studentId?: string;
  title?: string;
  content?: string;
  type?: LearnOSNoteType;
  folderId?: LearnOSNoteFolderId | null;
  tag?: string;
  mermaid?: string;
}

export interface ListLearnOSNotesResponse {
  ok: true;
  studentId: string;
  folders: LearnOSNoteFolder[];
  notes: LearnOSNote[];
}

export interface CreateLearnOSArtifactRequest {
  studentId?: string;
  kind: LearnOSArtifactKind;
  title: string;
  payload: Record<string, unknown>;
  sourceIds?: string[];
  sourceRefs?: import('./learnos-sources').LearnOSSourceRef[];
}

export interface ListLearnOSArtifactsResponse {
  ok: true;
  studentId: string;
  items: LearnOSArtifact[];
}

// 边界（安全红线，路由层强制）：
// title ≤160 字符；content ≤200k 字符；payload 序列化后 ≤200k；
// folder 深度 ≤5；单学生 notes ≤2000、artifacts ≤1000；
// 响应不得含服务器真实路径（realPath）。
