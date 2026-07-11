import { useStore } from '../index';
    import { hanaFetch } from '../../hooks/use-hana-fetch';
    import type { DeskSearchResult } from '../../types';
    import { hasServerConnection } from '../../services/server-connection';
    import { schedulePersistCurrentWorkspaceUiState } from '../workspace-ui-state-actions';
    import {
      activeDeskMountId,
      activeDeskRoot,
      addSelectedDeskAgentParam,
      beginDeskLoad,
      beginDeskTreeLoad,
      defaultDeskRoot,
      isCurrentDeskLoad,
      isCurrentDeskTreeLoad,
    } from './context';
    import {
      ancestorSubdirs,
      normalizeFolder,
      normalizeMountNativeRoot,
      normalizeSubdir,
      relativeSubdirForWorkspacePath,
      studioWorkspaceKey,
    } from './paths';
    import { loadJianContent } from './jian';
    import { updateDeskContextBtn } from './ui';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

export function deskNativeRootDir(s: Pick<ReturnType<typeof useStore.getState>, 'deskBasePath' | 'deskWorkspaceMountId' | 'deskWorkspaceNativeRoot'>): string | null {
  if (s.deskWorkspaceMountId) return s.deskWorkspaceNativeRoot || null;
  return s.deskBasePath || null;
}

export function deskFullPath(name: string): string | null {
  const root = deskNativeRootDir(useStore.getState());
  return root ? root + '/' + name : null;
}

export function deskCurrentDir(): string | null {
  return deskNativeRootDir(useStore.getState());
}

export async function loadDeskFiles(subdir?: string, overrideDir?: string | null, overrideMountId?: string | null): Promise<void> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  if (subdir !== undefined) s.setDeskCurrentPath('');
  const myVersion = beginDeskLoad();
  try {
    const params = new URLSearchParams();
    const mountId = activeDeskMountId(s, overrideMountId);
    // overrideDir 是显式调用契约：string 表示指定根目录，null 表示不复用旧 deskBasePath。
    // undefined 才走 store 中已有 deskBasePath，避免普通刷新丢失当前根目录。
    const dir = mountId ? undefined : activeDeskRoot(s, overrideDir);
    if (mountId) {
      params.set('mountId', mountId);
    } else if (dir) {
      params.set('dir', dir);
    }
    if (!mountId) {
      addSelectedDeskAgentParam(params, s);
    }
    const curPath = '';
    if (curPath) params.set('subdir', curPath);
    const qs = params.toString() ? `?${params}` : '';
    const res = await hanaFetch(`${mountId ? '/api/workbench/files' : '/api/desk/files'}${qs}`);
    const data = await res.json();
    if (!isCurrentDeskLoad(myVersion)) return;
    if (data.error) throw new Error(String(data.error));
    const st = useStore.getState();
    st.setDeskFiles(data.files || []);
    st.setDeskTreeFiles('', data.files || []);
    st.setDeskSelectedPath('');
    if (mountId) {
      st.setDeskWorkspaceMount(
        data.mountId || mountId,
        data.mount?.label || st.deskWorkspaceLabel || null,
        normalizeMountNativeRoot(data.mount?.nativeRootPath),
      );
      st.setDeskBasePath(studioWorkspaceKey(data.mountId || mountId));
    } else {
      st.setDeskWorkspaceMount(null);
      if (data.basePath) st.setDeskBasePath(data.basePath);
    }
    loadJianContent();
    updateDeskContextBtn();
  } catch (err) {
    console.error('[jian-desk] load failed:', err);
    if (!isCurrentDeskLoad(myVersion)) return;
    const st = useStore.getState();
    st.setDeskFiles([]);
    st.setDeskCurrentPath('');
    st.setDeskTreeFiles('', []);
    st.setDeskJianContent(null);
    updateDeskContextBtn();
  }
}

function deskTreeLoadKey(root: string | undefined, subdir: string): string {
  return `${root || ''}\n${subdir}`;
}

export async function loadDeskTreeFiles(subdir = '', options: { force?: boolean; overrideDir?: string | null; overrideMountId?: string | null } = {}): Promise<void> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  const mountId = activeDeskMountId(s, options.overrideMountId);
  const dir = mountId ? undefined : activeDeskRoot(s, options.overrideDir);
  const normalizedSubdir = normalizeSubdir(subdir);
  const cached = s.deskTreeFilesByPath?.[normalizedSubdir];
  if (cached && !options.force) return;

  const key = deskTreeLoadKey(mountId ? studioWorkspaceKey(mountId) : dir, normalizedSubdir);
  const myVersion = beginDeskTreeLoad(key);

  try {
    const params = new URLSearchParams();
    if (mountId) {
      params.set('mountId', mountId);
    } else if (dir) {
      params.set('dir', dir);
    }
    if (normalizedSubdir) params.set('subdir', normalizedSubdir);
    if (!mountId) addSelectedDeskAgentParam(params, s);
    const qs = params.toString() ? `?${params}` : '';
    const res = await hanaFetch(`${mountId ? '/api/workbench/files' : '/api/desk/files'}${qs}`);
    const data = await res.json();
    if (!isCurrentDeskTreeLoad(key, myVersion)) return;
    if (data.error) throw new Error(String(data.error));
    const st = useStore.getState();
    if (mountId) {
      st.setDeskWorkspaceMount(
        data.mountId || mountId,
        data.mount?.label || st.deskWorkspaceLabel || null,
        normalizeMountNativeRoot(data.mount?.nativeRootPath),
      );
      st.setDeskBasePath(studioWorkspaceKey(data.mountId || mountId));
    } else {
      st.setDeskWorkspaceMount(null);
      if (data.basePath) st.setDeskBasePath(data.basePath);
    }
    st.setDeskTreeFiles(normalizedSubdir, data.files || []);
    if (!normalizedSubdir) st.setDeskFiles(data.files || []);
  } catch (err) {
    console.error('[desk-tree] load failed:', err);
    if (!isCurrentDeskTreeLoad(key, myVersion)) return;
    useStore.getState().setDeskTreeFiles(normalizedSubdir, []);
  }
}

export async function searchDeskFiles(query: string): Promise<DeskSearchResult[]> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return [];
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    const params = new URLSearchParams();
    const mountId = activeDeskMountId(s);
    const dir = mountId ? undefined : defaultDeskRoot(s);
    if (mountId) {
      params.set('mountId', mountId);
    } else if (dir) {
      params.set('dir', dir);
    }
    if (!mountId) addSelectedDeskAgentParam(params, s);
    params.set('q', trimmed);
    const res = await hanaFetch(`${mountId ? '/api/workbench/search' : '/api/desk/search-files'}?${params}`);
    const data = await res.json();
    if (data.error) throw new Error(String(data.error));
    return Array.isArray(data.results) ? data.results : [];
  } catch (err) {
    console.error('[desk] search failed:', err);
    return [];
  }
}

export async function jumpToDeskSearchResult(result: DeskSearchResult): Promise<void> {
  const target = normalizeSubdir(result.relativePath);
  if (!target) return;
  const parent = normalizeSubdir(result.parentSubdir);
  const foldersToExpand = result.isDir
    ? ancestorSubdirs(target)
    : ancestorSubdirs(parent);
  useStore.setState((s: any) => ({
    deskExpandedPaths: Array.from(new Set([...(s.deskExpandedPaths || []), ...foldersToExpand])),
    deskSelectedPath: target,
  }));
  schedulePersistCurrentWorkspaceUiState();
  for (const subdir of foldersToExpand) {
    await loadDeskTreeFiles(subdir);
  }
  useStore.getState().setDeskSelectedPath(target);
}

export async function revealDeskDirectory(directoryPath: string): Promise<boolean> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return false;
  if (s.deskWorkspaceMountId) return false;
  const root = normalizeFolder(s.deskBasePath) || defaultDeskRoot(s);
  const target = relativeSubdirForWorkspacePath(root, directoryPath);
  if (target == null) return false;

  const foldersToExpand = ancestorSubdirs(target);
  useStore.setState((state: any) => ({
    deskCurrentPath: '',
    rightWorkspaceTab: 'workspace',
    deskExpandedPaths: Array.from(new Set([...(state.deskExpandedPaths || []), ...foldersToExpand])),
    deskSelectedPath: target,
  }));
  schedulePersistCurrentWorkspaceUiState(root);

  await loadDeskTreeFiles('', { force: true, overrideDir: root });
  for (const subdir of foldersToExpand) {
    await loadDeskTreeFiles(subdir, { force: true, overrideDir: root });
  }

  useStore.setState((state: any) => ({
    deskCurrentPath: '',
    rightWorkspaceTab: 'workspace',
    deskExpandedPaths: Array.from(new Set([...(state.deskExpandedPaths || []), ...foldersToExpand])),
    deskSelectedPath: target,
  }));
  schedulePersistCurrentWorkspaceUiState(root);
  return true;
}
