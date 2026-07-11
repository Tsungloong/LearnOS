import { useStore } from '../index';
import { hanaFetch } from '../../hooks/use-hana-fetch';
import type { DeskFile } from '../../types';
import { isWebRuntime } from '../../utils/platform-runtime';
import { schedulePersistCurrentWorkspaceUiState } from '../workspace-ui-state-actions';
    import {
      activeDeskMountId,
      applyFilesForSubdir,
      selectedDeskAgentBody,
    } from './context';
    import { loadDeskTreeFiles } from './listing';
    import {
      childSubdir,
      isPlainFileName,
      joinDeskPath,
      normalizeSubdir,
      removeSubdirPrefix,
      replaceSubdirPrefix,
    } from './paths';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

const t = (key: string, vars?: Record<string, string | number>) => window.t?.(key, vars) ?? key;

    function uniqueNameForSubdir(subdir: string, baseName: string): string {
  const s = useStore.getState();
  const normalizedSubdir = normalizeSubdir(subdir);
  const files = s.deskTreeFilesByPath?.[normalizedSubdir]
    || (!normalizedSubdir ? s.deskFiles : []);
  const existing = new Set((files || []).map((f: { name: string }) => f.name));
  if (!existing.has(baseName)) return baseName;

  const dotIndex = baseName.lastIndexOf('.');
  const hasExtension = dotIndex > 0;
  const stem = hasExtension ? baseName.slice(0, dotIndex) : baseName;
  const ext = hasExtension ? baseName.slice(dotIndex) : '';
  let index = 2;
  while (existing.has(`${stem} ${index}${ext}`)) index += 1;
  return `${stem} ${index}${ext}`;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function deskUploadFiles(paths: string[]): Promise<void> {
  const s = useStore.getState();
  try {
    const res = await hanaFetch('/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selectedDeskAgentBody(s), action: 'upload', dir: s.deskBasePath || undefined, subdir: '', paths }),
    });
    const data = await res.json();
    if (data.files) {
      const st = useStore.getState();
      st.setDeskFiles(data.files);
      st.setDeskTreeFiles('', data.files);
    }
  } catch (err) {
    console.error('[jian-desk] upload failed:', err);
  }
}

export async function deskUploadFilesToSubdir(paths: string[], subdir: string): Promise<void> {
  const s = useStore.getState();
  const normalizedSubdir = subdir.replace(/^\/+|\/+$/g, '');
  try {
    const res = await hanaFetch('/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selectedDeskAgentBody(s), action: 'upload', dir: s.deskBasePath || undefined, subdir: normalizedSubdir, paths }),
    });
    const data = await res.json();
    if (data.files) {
      const st = useStore.getState();
      st.setDeskTreeFiles(normalizedSubdir, data.files);
      if (!normalizedSubdir) st.setDeskFiles(data.files);
    }
  } catch (err) {
    console.error('[jian-desk] upload to tree failed:', err);
  }
}

export async function deskUploadBrowserFilesToSubdir(files: File[], subdir: string): Promise<boolean> {
  const s = useStore.getState();
  const normalizedSubdir = normalizeSubdir(subdir);
  const mountId = activeDeskMountId(s) || 'default';
  if (!s.deskBasePath || files.length === 0) return false;
  try {
    const payloadFiles = await Promise.all(files.map(async file => ({
      name: file.name,
      type: file.type || '',
      contentBase64: await blobToBase64(file),
    })));
    const res = await hanaFetch('/api/workbench/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mountId,
        subdir: normalizedSubdir,
        files: payloadFiles,
      }),
    });
    const data = await res.json();
    if (data.error || data.ok === false) {
      console.error('[jian-desk] workbench upload error:', data.error || data.results);
      return false;
    }
    if (data.files) applyFilesForSubdir(normalizedSubdir, data.files);
    return true;
  } catch (err) {
    console.error('[jian-desk] workbench upload failed:', err);
    return false;
  }
}

export async function deskCreateFileInSubdir(subdir: string, name: string, text: string): Promise<boolean> {
  const s = useStore.getState();
  const normalizedSubdir = normalizeSubdir(subdir);
  const trimmed = name.trim();
  if (!isPlainFileName(trimmed)) return false;
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'create', mountId, subdir: normalizedSubdir, name: trimmed, content: text }
        : {
            ...selectedDeskAgentBody(s),
            action: 'create',
            dir: s.deskBasePath || undefined,
            subdir: normalizedSubdir,
            name: trimmed,
            content: text,
          }),
    });
    const data = await res.json();
    if (data.error) { console.error('[desk] create file error:', data.error); return false; }
    if (data.files) applyFilesForSubdir(normalizedSubdir, data.files);
    return true;
  } catch (err) {
    console.error('[jian-desk] create failed:', err);
    return false;
  }
}

export async function deskCreateFile(text: string): Promise<void> {
  const d = new Date();
  const ts = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const locale = window.i18n?.locale || 'zh';
  const prefix = locale.startsWith('zh') ? '备注' : locale.startsWith('ja') ? 'メモ' : locale.startsWith('ko') ? '메모' : 'note';
  const name = uniqueNameForSubdir('', `${ts}-${prefix}.md`);
  await deskCreateFileInSubdir('', name, text);
}

export async function deskMoveFiles(names: string[], destFolder: string): Promise<void> {
  const s = useStore.getState();
  const mountId = activeDeskMountId(s);
  try {
    if (mountId) {
      for (const name of names) {
        if (!isPlainFileName(name)) continue;
        const res = await hanaFetch('/api/workbench/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'move', mountId, subdir: '', name, destSubdir: destFolder }),
        });
        const data = await res.json();
        if (data.error) throw new Error(String(data.error));
        if (data.files) {
          const st = useStore.getState();
          st.setDeskFiles(data.files);
          st.setDeskTreeFiles('', data.files);
        }
      }
      return;
    }
    const res = await hanaFetch('/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selectedDeskAgentBody(s), action: 'move', dir: s.deskBasePath || undefined, subdir: '', names, destFolder }),
    });
    const data = await res.json();
    if (data.files) {
      const st = useStore.getState();
      st.setDeskFiles(data.files);
      st.setDeskTreeFiles('', data.files);
    }
  } catch (err) {
    console.error('[jian-desk] move failed:', err);
  }
}

export interface DeskTreeMoveItem {
  sourceSubdir: string;
  name: string;
  isDirectory?: boolean;
}

function applyRenamedDirectoryCache(oldSubdir: string, newSubdir: string): void {
  useStore.setState((s: any) => {
    const nextTree: Record<string, DeskFile[]> = {};
    for (const [key, files] of Object.entries(s.deskTreeFilesByPath || {})) {
      const nextKey = replaceSubdirPrefix(key, oldSubdir, newSubdir);
      nextTree[nextKey] = files as DeskFile[];
    }
    return {
      deskTreeFilesByPath: nextTree,
      deskExpandedPaths: (s.deskExpandedPaths || []).map((path: string) => replaceSubdirPrefix(path, oldSubdir, newSubdir)),
      deskSelectedPath: replaceSubdirPrefix(s.deskSelectedPath || '', oldSubdir, newSubdir),
      deskCurrentPath: '',
    };
  });
  schedulePersistCurrentWorkspaceUiState();
}

function pruneRemovedDirectoryCache(removedSubdirs: string[]): void {
  if (removedSubdirs.length === 0) return;
  useStore.setState((s: any) => {
    const nextTree: Record<string, DeskFile[]> = {};
    for (const [key, files] of Object.entries(s.deskTreeFilesByPath || {})) {
      if (removedSubdirs.some(prefix => removeSubdirPrefix(key, prefix))) continue;
      nextTree[key] = files as DeskFile[];
    }
    return {
      deskTreeFilesByPath: nextTree,
      deskExpandedPaths: (s.deskExpandedPaths || []).filter((path: string) => !removedSubdirs.some(prefix => removeSubdirPrefix(path, prefix))),
      deskSelectedPath: removedSubdirs.some(prefix => removeSubdirPrefix(s.deskSelectedPath || '', prefix)) ? '' : s.deskSelectedPath,
    };
  });
  schedulePersistCurrentWorkspaceUiState();
}

export async function deskMoveTreeFiles(items: DeskTreeMoveItem[], destSubdir: string): Promise<void> {
  const s = useStore.getState();
  if (items.length === 0) return;
  const normalizedDest = destSubdir.replace(/^\/+|\/+$/g, '');
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? {
            action: 'movePaths',
            mountId,
            items: items.map(item => ({
              sourceSubdir: item.sourceSubdir.replace(/^\/+|\/+$/g, ''),
              name: item.name,
              isDirectory: !!item.isDirectory,
            })),
            destSubdir: normalizedDest,
            currentSubdir: '',
          }
        : {
            ...selectedDeskAgentBody(s),
            action: 'movePaths',
            dir: s.deskBasePath || undefined,
            items: items.map(item => ({
              sourceSubdir: item.sourceSubdir.replace(/^\/+|\/+$/g, ''),
              name: item.name,
              isDirectory: !!item.isDirectory,
            })),
            destSubdir: normalizedDest,
            currentSubdir: '',
          }),
    });
    const data = await res.json();
    const st = useStore.getState();
    if (data.filesByPath && typeof data.filesByPath === 'object') {
      for (const [subdir, files] of Object.entries(data.filesByPath)) {
        st.setDeskTreeFiles(subdir, files as DeskFile[]);
        if (normalizeSubdir(subdir) === '') st.setDeskFiles(files as DeskFile[]);
      }
    }
    if (data.files && !data.filesByPath) {
      st.setDeskFiles(data.files);
      st.setDeskTreeFiles('', data.files);
    }
  } catch (err) {
    console.error('[jian-desk] tree move failed:', err);
  }
}

export async function deskRenameTreeItem(sourceSubdir: string, oldName: string, newName: string, isDirectory = false): Promise<boolean> {
  const s = useStore.getState();
  const normalizedSource = normalizeSubdir(sourceSubdir);
  const trimmed = newName.trim();
  if (!isPlainFileName(oldName) || !isPlainFileName(trimmed)) return false;
  if (oldName === trimmed) return true;
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'rename', mountId, subdir: normalizedSource, oldName, newName: trimmed }
        : {
            ...selectedDeskAgentBody(s),
            action: 'rename',
            dir: s.deskBasePath || undefined,
            subdir: normalizedSource,
            oldName,
            newName: trimmed,
          }),
    });
    const data = await res.json();
    if (data.error) { console.error('[desk] tree rename error:', data.error); return false; }
    if (isDirectory) {
      applyRenamedDirectoryCache(childSubdir(normalizedSource, oldName), childSubdir(normalizedSource, trimmed));
    }
    if (data.files) {
      const st = useStore.getState();
      st.setDeskTreeFiles(normalizedSource, data.files);
      if (!normalizedSource) st.setDeskFiles(data.files);
    }
    return true;
  } catch (err) {
    console.error('[desk] tree rename failed:', err);
    return false;
  }
}

export async function deskTrashTreeItems(items: DeskTreeMoveItem[]): Promise<boolean> {
  const s = useStore.getState();
  if (isWebRuntime() || activeDeskMountId(s)) {
    return deskSafeDeleteMobileWorkbenchItems(items);
  }
  const trashItem = window.platform?.trashItem;
  if (!trashItem) {
    console.error('[desk] system trash is not available');
    return false;
  }
  if (!s.deskBasePath || items.length === 0) return false;

  const affectedParents = new Set<string>();
  const removedDirs: string[] = [];
  const paths = items.map(item => ({
    ...item,
    sourceSubdir: normalizeSubdir(item.sourceSubdir),
    path: joinDeskPath(s.deskBasePath, item.sourceSubdir, item.name),
  }));

  let trashedCount = 0;
  try {
    for (const item of paths) {
      if (!isPlainFileName(item.name)) break;
      const ok = await trashItem(item.path);
      if (!ok) break;
      trashedCount += 1;
      affectedParents.add(item.sourceSubdir);
      if (item.isDirectory) removedDirs.push(childSubdir(item.sourceSubdir, item.name));
    }
  } catch (err) {
    console.error('[desk] tree trash failed:', err);
  } finally {
    pruneRemovedDirectoryCache(removedDirs);
    for (const parent of affectedParents) {
      await loadDeskTreeFiles(parent, { force: true });
    }
  }
  return trashedCount === paths.length;
}

async function deskSafeDeleteMobileWorkbenchItems(items: DeskTreeMoveItem[]): Promise<boolean> {
  const s = useStore.getState();
  if (!s.deskBasePath || items.length === 0) return false;
  const mountId = activeDeskMountId(s) || 'default';

  const paths = items.map(item => ({
    ...item,
    sourceSubdir: normalizeSubdir(item.sourceSubdir),
  }));
  const removedDirs: string[] = [];
  let deletedCount = 0;

  try {
    for (const item of paths) {
      if (!isPlainFileName(item.name)) break;
      const res = await hanaFetch('/api/workbench/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'safeDelete',
          mountId,
          subdir: item.sourceSubdir,
          name: item.name,
        }),
      });
      const data = await res.json();
      if (data.error || data.ok === false) break;
      deletedCount += 1;
      if (data.files) applyFilesForSubdir(item.sourceSubdir, data.files);
      if (item.isDirectory) removedDirs.push(childSubdir(item.sourceSubdir, item.name));
    }
  } catch (err) {
    console.error('[desk] workbench safe delete failed:', err);
  } finally {
    pruneRemovedDirectoryCache(removedDirs);
  }

  return deletedCount === paths.length;
}

export async function deskRemoveFile(name: string): Promise<void> {
  const s = useStore.getState();
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'safeDelete', mountId, subdir: '', name }
        : { ...selectedDeskAgentBody(s), action: 'remove', dir: s.deskBasePath || undefined, subdir: '', name }),
    });
    const data = await res.json();
    if (data.files) {
      const st = useStore.getState();
      st.setDeskFiles(data.files);
      st.setDeskTreeFiles('', data.files);
    }
  } catch (err) {
    console.error('[jian-desk] remove failed:', err);
  }
}

export async function deskMkdir(): Promise<string | null> {
  const name = uniqueNameForSubdir('', t('desk.newFolder'));
  return await deskMkdirInSubdir('', name) ? name : null;
}

export async function deskMkdirInSubdir(subdir: string, name: string): Promise<boolean> {
  const s = useStore.getState();
  const normalizedSubdir = normalizeSubdir(subdir);
  const trimmed = name.trim();
  if (!isPlainFileName(trimmed)) return false;
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'mkdir', mountId, subdir: normalizedSubdir, name: trimmed }
        : {
            ...selectedDeskAgentBody(s),
            action: 'mkdir',
            dir: s.deskBasePath || undefined,
            subdir: normalizedSubdir,
            name: trimmed,
          }),
    });
    const data = await res.json();
    if (data.error) { console.error('[desk] mkdir error:', data.error); return false; }
    if (data.files) applyFilesForSubdir(normalizedSubdir, data.files);
    return true;
  } catch (err) {
    console.error('[desk] mkdir failed:', err);
    return false;
  }
}

export async function deskRenameFile(oldName: string, newName: string): Promise<boolean> {
  const s = useStore.getState();
  const mountId = activeDeskMountId(s);
  try {
    const res = await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'rename', mountId, subdir: '', oldName, newName }
        : { ...selectedDeskAgentBody(s), action: 'rename', dir: s.deskBasePath || undefined, subdir: '', oldName, newName }),
    });
    const data = await res.json();
    if (data.error) { console.error('[desk] rename error:', data.error); return false; }
    if (data.files) {
      const st = useStore.getState();
      st.setDeskFiles(data.files);
      st.setDeskTreeFiles('', data.files);
    }
    return true;
  } catch (err) { console.error('[desk] rename failed:', err); return false; }
}
