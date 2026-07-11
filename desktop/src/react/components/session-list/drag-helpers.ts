import type { DragEvent } from 'react';
import {
  FOLDER_DRAG_MIME,
  PROJECT_DRAG_MIME,
  SESSION_DRAG_MIME,
  type SidebarDragState,
} from './types';

export function dragSessionPath(event: DragEvent, state: SidebarDragState): string | null {
  const fromState = state?.kind === 'session' ? state.sessionPath : null;
  return event.dataTransfer.getData(SESSION_DRAG_MIME) || fromState;
}

export function dragProjectId(event: DragEvent, state: SidebarDragState): string | null {
  const fromState = state?.kind === 'project' ? state.projectId : null;
  return event.dataTransfer.getData(PROJECT_DRAG_MIME) || fromState;
}

export function dragFolderId(event: DragEvent, state: SidebarDragState): string | null {
  const fromState = state?.kind === 'folder' ? state.folderId : null;
  return event.dataTransfer.getData(FOLDER_DRAG_MIME) || fromState;
}
