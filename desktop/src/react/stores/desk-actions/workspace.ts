import { useStore } from '../index';
    import { hanaFetch } from '../../hooks/use-hana-fetch';
    import { clearChat } from '../agent-actions';
    import type { StudioWorkspace } from '../../types';
    import type { WorkspaceDeskState } from '../desk-slice';
    import {
      hydratePersistedPreviewItems,
      loadPersistedWorkspaceUiState,
      schedulePersistCurrentWorkspaceUiState,
    } from '../workspace-ui-state-actions';
    import { hasServerConnection } from '../../services/server-connection';
    import {
      mergeWorkspaceHistory,
      removeWorkspaceHistoryEntries,
    } from '../../../../../shared/workspace-history.ts';
    import { invalidateDeskLoads } from './context';
    import { loadDeskFiles, loadDeskTreeFiles } from './listing';
    import {
      deskStateRootKey,
      normalizeFolder,
      normalizeMountId,
      normalizeMountNativeRoot,
    } from './paths';
    import { updateDeskContextBtn } from './ui';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

function normalizeStudioWorkspace(value: any): StudioWorkspace | null {
  const mountId = normalizeMountId(value?.mountId);
  const workspaceId = typeof value?.workspaceId === 'string' && value.workspaceId.trim()
    ? value.workspaceId.trim()
    : mountId;
  if (!mountId || !workspaceId) return null;
  return {
    workspaceId,
    mountId,
    label: typeof value?.label === 'string' && value.label.trim() ? value.label.trim() : mountId,
    sourceKind: typeof value?.sourceKind === 'string' ? value.sourceKind : null,
    provider: typeof value?.provider === 'string' ? value.provider : null,
    presentation: typeof value?.presentation === 'string' ? value.presentation : null,
    capabilities: Array.isArray(value?.capabilities) ? value.capabilities.filter((cap: unknown): cap is string => typeof cap === 'string') : [],
    isDefault: value?.isDefault === true,
    nativeRootPath: normalizeFolder(value?.nativeRootPath),
  };
}

export async function loadStudioWorkspaces(): Promise<StudioWorkspace[]> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return [];
  try {
    const res = await hanaFetch('/api/studio/workspaces');
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    const workspaces = (Array.isArray(data.workspaces) ? data.workspaces : [])
      .map(normalizeStudioWorkspace)
      .filter((workspace: StudioWorkspace | null): workspace is StudioWorkspace => !!workspace);
    useStore.getState().setStudioWorkspaces(workspaces);
    return workspaces;
  } catch (err) {
    console.error('[workspace] load studio workspaces failed:', err);
    return [];
  }
}

export async function createLocalStudioWorkspaceFromFolder(folder: string): Promise<StudioWorkspace | null> {
  const normalized = normalizeFolder(folder);
  const s = useStore.getState();
  if (!normalized || !hasServerConnection(s)) return null;
  try {
    const res = await hanaFetch('/api/studio/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: normalized }),
    });
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    const workspace = normalizeStudioWorkspace(data.workspace);
    if (!workspace) throw new Error('invalid workspace response');
    useStore.setState((state: any) => ({
      studioWorkspaces: [
        workspace,
        ...(state.studioWorkspaces || []).filter((item: StudioWorkspace) => item.mountId !== workspace.mountId),
      ],
    }));
    return workspace;
  } catch (err) {
    console.error('[workspace] create local studio workspace failed:', err);
    return null;
  }
}

export async function applyStudioWorkspace(workspace: Pick<StudioWorkspace, 'mountId' | 'label'> & Partial<Pick<StudioWorkspace, 'nativeRootPath'>>): Promise<void> {
  const mountId = normalizeMountId(workspace.mountId);
  if (!mountId) return;
  const label = typeof workspace.label === 'string' && workspace.label.trim() ? workspace.label.trim() : mountId;
  const nativeRootPath = normalizeMountNativeRoot(workspace.nativeRootPath);
  useStore.setState((s: any) => ({
    selectedWorkspaceMountId: mountId,
    selectedWorkspaceLabel: label,
    selectedFolder: null,
    workspaceFolders: s.workspaceFolders || [],
  }));
  void activateWorkspaceDesk(null, { mountId, label, nativeRootPath, reload: false });
  const s = useStore.getState();
  if (!s.pendingNewSession) {
    useStore.setState({ currentSessionPath: null, pendingNewSession: true });
    clearChat();
    useStore.getState().requestInputFocus();
  }
  await loadDeskFiles('', null, mountId);
}

function buildWorkspaceDeskState(s: ReturnType<typeof useStore.getState>): WorkspaceDeskState {
  const openTabs = [...(s.openTabs || [])];
  const activeTabId = s.activeTabId && openTabs.includes(s.activeTabId)
    ? s.activeTabId
    : (openTabs[0] || null);
  return {
    deskCurrentPath: '',
    deskFiles: [...(s.deskFiles || [])],
    deskTreeFilesByPath: { ...(s.deskTreeFilesByPath || {}) },
    deskExpandedPaths: [...(s.deskExpandedPaths || [])],
    deskSelectedPath: s.deskSelectedPath || '',
    deskJianContent: s.deskJianContent ?? null,
    cwdSkills: [...(s.cwdSkills || [])],
    cwdSkillsOpen: !!s.cwdSkillsOpen,
    jianDrawerOpen: !!s.jianDrawerOpen,
    rightWorkspaceTab: s.rightWorkspaceTab || 'workspace',
    jianView: s.jianView || 'desk',
    previewOpen: !!s.previewOpen,
    openTabs,
    activeTabId,
  };
}

function activePreviewTabId(openTabs: string[], activeTabId: string | null | undefined): string | null {
  return activeTabId && openTabs.includes(activeTabId)
    ? activeTabId
    : (openTabs[0] || null);
}

export function captureCurrentWorkspaceDeskState(root?: string | null): void {
  const s = useStore.getState();
  const key = deskStateRootKey(root ?? s.deskBasePath, s.deskWorkspaceMountId);
  if (!key) return;
  s.setWorkspaceDeskState(key, buildWorkspaceDeskState(s));
  schedulePersistCurrentWorkspaceUiState(key);
}

export async function activateWorkspaceDesk(root: string | null | undefined, options: {
  reload?: boolean;
  mountId?: string | null;
  label?: string | null;
  nativeRootPath?: string | null;
} = {}): Promise<void> {
  // Any workspace activation owns the visible desk state. Invalidate older file
  // loads even when the caller delays the reload until after another step
  // such as persisting workspace history.
  invalidateDeskLoads();

  const mountId = normalizeMountId(options.mountId);
  const normalized = mountId ? null : normalizeFolder(root);
  const workspaceKey = deskStateRootKey(normalized, mountId);
  const s = useStore.getState();
  const currentRoot = deskStateRootKey(s.deskBasePath, s.deskWorkspaceMountId);

  if (currentRoot) {
    captureCurrentWorkspaceDeskState(currentRoot);
  }

  if (!workspaceKey) {
    useStore.setState({
      deskBasePath: '',
      deskWorkspaceMountId: null,
      deskWorkspaceLabel: null,
      deskWorkspaceNativeRoot: null,
      deskCurrentPath: '',
      deskFiles: [],
      deskTreeFilesByPath: {},
      deskExpandedPaths: [],
      deskDirtyTreePaths: [],
      deskSelectedPath: '',
      deskJianContent: null,
      cwdSkills: [],
      cwdSkillsOpen: false,
      jianDrawerOpen: false,
      rightWorkspaceTab: 'workspace',
      jianView: 'desk',
      previewOpen: false,
      openTabs: [],
      activeTabId: null,
    });
    updateDeskContextBtn();
    return;
  }

  const latest = useStore.getState();
  const saved = latest.workspaceDeskStateByRoot?.[workspaceKey] || null;
  const savedOpenTabs = saved?.openTabs || [];

  useStore.setState({
    deskBasePath: normalized || workspaceKey,
    deskWorkspaceMountId: mountId,
    deskWorkspaceLabel: options.label || null,
    // 种子值来自调用方携带的服务端披露（如 applyStudioWorkspace 的 workspace 对象）；
    // 后续 loadDeskFiles 的 mount 响应是同一来源的权威刷新。
    deskWorkspaceNativeRoot: mountId ? normalizeMountNativeRoot(options.nativeRootPath) : null,
    deskCurrentPath: '',
    deskFiles: [],
    deskTreeFilesByPath: saved?.deskTreeFilesByPath || {},
    deskExpandedPaths: saved?.deskExpandedPaths || [],
    deskDirtyTreePaths: [],
    deskSelectedPath: saved?.deskSelectedPath || '',
    deskJianContent: null,
    cwdSkills: saved?.cwdSkills || [],
    cwdSkillsOpen: saved?.cwdSkillsOpen || false,
    jianDrawerOpen: saved?.jianDrawerOpen ?? false,
    rightWorkspaceTab: saved?.rightWorkspaceTab || 'workspace',
    jianView: saved?.jianView || 'desk',
    previewOpen: saved?.previewOpen ?? false,
    openTabs: savedOpenTabs,
    activeTabId: activePreviewTabId(savedOpenTabs, saved?.activeTabId),
  });
  updateDeskContextBtn();

  if (!saved) {
    const persisted = await loadPersistedWorkspaceUiState(workspaceKey);
    const restoredPreviewItems = mountId ? [] : await hydratePersistedPreviewItems(workspaceKey, persisted);
    const restoredPreviewItemsById = new Map(restoredPreviewItems.map(item => [item.id, item]));
    const restoredOpenTabs = persisted?.openTabs?.filter(id => restoredPreviewItemsById.has(id)) || [];
    const restoredActiveTabId = activePreviewTabId(restoredOpenTabs, persisted?.activeTabId);
    if (persisted && deskStateRootKey(useStore.getState().deskBasePath, useStore.getState().deskWorkspaceMountId) === workspaceKey) {
      useStore.setState((state: any) => ({
        deskCurrentPath: '',
        deskExpandedPaths: persisted.deskExpandedPaths || [],
        deskSelectedPath: persisted.deskSelectedPath || '',
        rightWorkspaceTab: persisted.rightWorkspaceTab || 'workspace',
        jianView: persisted.jianView || 'desk',
        jianDrawerOpen: persisted.jianDrawerOpen ?? false,
        previewOpen: !!persisted.previewOpen,
        openTabs: restoredOpenTabs,
        activeTabId: restoredActiveTabId,
        ...(restoredPreviewItems.length > 0
          ? {
              previewItems: [
                ...state.previewItems.filter((item: any) => !restoredPreviewItemsById.has(item.id)),
                ...restoredPreviewItems,
              ],
            }
          : {}),
      }));
    }
  }

  if (options.reload === false) return;
  await loadDeskFiles('', normalized, mountId);
  const expandedPaths = useStore.getState().deskExpandedPaths || [];
  for (const subdir of expandedPaths) {
    await loadDeskTreeFiles(subdir, { force: true, overrideDir: normalized, overrideMountId: mountId });
  }
}

export async function applyFolder(folder: string): Promise<void> {
  const normalized = normalizeFolder(folder);
  if (!normalized) return;
  useStore.setState((s: any) => ({
    selectedFolder: normalized,
    selectedWorkspaceMountId: null,
    selectedWorkspaceLabel: null,
    cwdHistory: mergeWorkspaceHistory(s.cwdHistory, [normalized]),
    workspaceFolders: (s.workspaceFolders || []).filter((p: string) => normalizeFolder(p) !== normalized),
  }));
  void activateWorkspaceDesk(normalized, { mountId: null, reload: false });
  const s = useStore.getState();
  if (!s.pendingNewSession) {
    useStore.setState({ currentSessionPath: null, pendingNewSession: true });
    clearChat();
    useStore.getState().requestInputFocus();
  }
  await persistWorkspaceHistory(normalized);
  await loadDeskFiles('', normalized);
}

async function persistWorkspaceHistory(folder: string): Promise<void> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  try {
    const res = await hanaFetch('/api/config/workspaces/recent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: folder }),
    });
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    if (Array.isArray(data.cwd_history)) {
      useStore.setState({ cwdHistory: mergeWorkspaceHistory(data.cwd_history, []) });
    }
  } catch (err) {
    console.error('[workspace] persist history failed:', err);
  }
}

export async function removeRecentWorkspace(folder: string): Promise<void> {
  const normalized = normalizeFolder(folder);
  if (!normalized) return;
  useStore.setState((s: any) => ({
    cwdHistory: removeWorkspaceHistoryEntries(s.cwdHistory, [normalized]),
  }));
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  try {
    const res = await hanaFetch('/api/config/workspaces/recent', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: normalized }),
    });
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    if (Array.isArray(data.cwd_history)) {
      useStore.setState({ cwdHistory: mergeWorkspaceHistory(data.cwd_history, []) });
    }
  } catch (err) {
    console.error('[workspace] remove recent history failed:', err);
  }
}

export async function clearRecentWorkspaces(): Promise<void> {
  useStore.setState({ cwdHistory: [] });
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  try {
    const res = await hanaFetch('/api/config/workspaces/recent/all', {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    if (Array.isArray(data.cwd_history)) {
      useStore.setState({ cwdHistory: mergeWorkspaceHistory(data.cwd_history, []) });
    }
  } catch (err) {
    console.error('[workspace] clear recent history failed:', err);
  }
}

export function addWorkspaceFolder(folder: string): void {
  const normalized = normalizeFolder(folder);
  if (!normalized) return;
  useStore.setState((s: any) => {
    const primary = normalizeFolder(s.selectedFolder) || normalizeFolder(s.homeFolder);
    if (normalized === primary) return {};
    if ((s.workspaceFolders || []).includes(normalized)) return {};
    return { workspaceFolders: [...(s.workspaceFolders || []), normalized] };
  });
}

export function removeWorkspaceFolder(folder: string): void {
  const normalized = normalizeFolder(folder);
  if (!normalized) return;
  useStore.setState((s: any) => ({
    workspaceFolders: (s.workspaceFolders || []).filter((p: string) => p !== normalized),
  }));
}

export function initJian(): void {
  const legacy = localStorage.getItem('hana-jian');
  const savedJian = legacy ?? localStorage.getItem('hana-jian-chat');
  if (savedJian !== null && legacy === null) {
    localStorage.setItem('hana-jian', savedJian);
  }
  if (savedJian !== null) useStore.getState().setJianOpen(savedJian !== 'closed');
  const s = useStore.getState();
  void activateWorkspaceDesk(s.selectedFolder || s.homeFolder || null);
}
