import type { SessionViewMode } from '../session-sections';
import {
  SESSION_VIEW_MODE_KEY,
  type BrowserSessionState,
  type SessionSearchResult,
  type SidebarProjectViewPrefs,
} from './types';

export function normalizeBrowserSessionStates(data: unknown): Record<string, BrowserSessionState> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const result: Record<string, BrowserSessionState> = {};
  for (const [sessionPath, rawState] of Object.entries(data as Record<string, unknown>)) {
    if (typeof rawState === 'string') {
      result[sessionPath] = {
        url: rawState,
        running: false,
        resumable: true,
        unavailableReason: null,
      };
      continue;
    }
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) continue;
    const state = rawState as Partial<BrowserSessionState>;
    result[sessionPath] = {
      url: typeof state.url === 'string' ? state.url : null,
      running: state.running === true,
      resumable: state.resumable !== false,
      unavailableReason: typeof state.unavailableReason === 'string' ? state.unavailableReason : null,
    };
  }
  return result;
}

export function normalizeSessionSearchResults(data: unknown): SessionSearchResult[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const results = (data as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];

  return results.flatMap((raw): SessionSearchResult[] => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    const item = raw as Partial<SessionSearchResult>;
    if (typeof item.path !== 'string' || !item.path) return [];
    return [{
      path: item.path,
      title: typeof item.title === 'string' ? item.title : null,
      firstMessage: typeof item.firstMessage === 'string' ? item.firstMessage : '',
      modified: typeof item.modified === 'string' ? item.modified : '',
      messageCount: typeof item.messageCount === 'number' ? item.messageCount : 0,
      agentId: typeof item.agentId === 'string' ? item.agentId : null,
      agentName: typeof item.agentName === 'string' ? item.agentName : null,
      cwd: typeof item.cwd === 'string' ? item.cwd : null,
      projectId: typeof item.projectId === 'string' ? item.projectId : null,
      pinnedAt: typeof item.pinnedAt === 'string' ? item.pinnedAt : null,
      hasSummary: item.hasSummary === true,
      rcAttachment: null,
      agentDeleted: item.agentDeleted === true,
      readOnlyReason: typeof item.readOnlyReason === 'string' ? item.readOnlyReason : undefined,
      continuationAvailable: item.continuationAvailable === true,
      deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : undefined,
      matchKind: item.matchKind === 'content' ? 'content' : 'title',
      snippet: typeof item.snippet === 'string' ? item.snippet : '',
      score: typeof item.score === 'number' ? item.score : undefined,
    }];
  });
}

export function readInitialSessionViewMode(): SessionViewMode {
  try {
    return window.localStorage?.getItem(SESSION_VIEW_MODE_KEY) === 'project' ? 'project' : 'time';
  } catch {
    return 'time';
  }
}

function uniqueStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function normalizeSidebarProjectViewPrefs(data: unknown): SidebarProjectViewPrefs {
  const raw = data && typeof data === 'object' && !Array.isArray(data)
    ? (data as { sidebarUi?: unknown; projectView?: unknown })
    : {};
  const sidebarUi = raw.sidebarUi && typeof raw.sidebarUi === 'object' && !Array.isArray(raw.sidebarUi)
    ? raw.sidebarUi as { projectView?: unknown }
    : raw;
  const projectView = sidebarUi.projectView && typeof sidebarUi.projectView === 'object' && !Array.isArray(sidebarUi.projectView)
    ? sidebarUi.projectView as Partial<SidebarProjectViewPrefs>
    : {};
  return {
    collapsedProjectIds: uniqueStringArray(projectView.collapsedProjectIds),
    collapsedFolderIds: uniqueStringArray(projectView.collapsedFolderIds),
    showAllProjectIds: uniqueStringArray(projectView.showAllProjectIds),
  };
}

export function sidebarProjectViewPayload(
  collapsedProjectIds: Set<string>,
  collapsedFolderIds: Set<string>,
  showAllProjectIds: Set<string>,
): { projectView: SidebarProjectViewPrefs } {
  return {
    projectView: {
      collapsedProjectIds: [...collapsedProjectIds],
      collapsedFolderIds: [...collapsedFolderIds],
      showAllProjectIds: [...showAllProjectIds],
    },
  };
}
