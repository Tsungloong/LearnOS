import type { Session } from '../../types';
import type { SessionProjectFolderGroup, SessionProjectGroup } from '../../types/session-projects';

export const SESSION_VIEW_MODE_KEY = 'hana-session-sidebar-view-mode';
export const SESSION_DRAG_MIME = 'application/x-hana-session-path';
export const PROJECT_DRAG_MIME = 'application/x-hana-project-id';
export const FOLDER_DRAG_MIME = 'application/x-hana-project-folder-id';
export const PROJECT_SESSION_PREVIEW_LIMIT = 5;

export type SidebarDragState =
  | { kind: 'session'; sessionPath: string }
  | { kind: 'project'; projectId: string }
  | { kind: 'folder'; folderId: string }
  | null;

export type ProjectNameDialogState =
  | { kind: 'create-project'; value: string }
  | { kind: 'rename-project'; projectId: string; value: string }
  | { kind: 'rename-folder'; folderId: string; value: string }
  | null;

export type ProjectActionMenuState = {
  position: { x: number; y: number };
  project: SessionProjectGroup;
} | null;

export type FolderActionMenuState = {
  position: { x: number; y: number };
  folder: SessionProjectFolderGroup;
} | null;

export interface SidebarProjectViewPrefs {
  collapsedProjectIds: string[];
  collapsedFolderIds: string[];
  showAllProjectIds: string[];
}

export interface BrowserSessionState {
  url: string | null;
  running: boolean;
  resumable: boolean;
  unavailableReason: string | null;
}

export interface SessionSearchResult extends Session {
  matchKind: 'title' | 'content';
  snippet: string;
  score?: number;
}
