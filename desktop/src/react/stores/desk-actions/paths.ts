import { normalizeWorkspacePath } from '../../../../../shared/workspace-history.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

export function normalizeFolder(value: string | null | undefined): string | null {
  return normalizeWorkspacePath(value);
}

export function normalizeMountId(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function studioWorkspaceKey(mountId: string): string {
  return `studio:${mountId}`;
}

export function deskStateRootKey(root: string | null | undefined, mountId: string | null | undefined): string | null {
  const normalizedMountId = normalizeMountId(mountId);
  if (normalizedMountId) return studioWorkspaceKey(normalizedMountId);
  return normalizeFolder(root);
}

export function normalizeMountNativeRoot(value: unknown): string | null {
  return normalizeFolder(typeof value === 'string' ? value : null);
}

export function normalizeSubdir(value: string | null | undefined): string {
  return (value || '').replace(/^\/+|\/+$/g, '');
}

export function childSubdir(parent: string, name: string): string {
  const normalized = normalizeSubdir(parent);
  return normalized ? `${normalized}/${name}` : name;
}

export function ancestorSubdirs(pathValue: string): string[] {
  const normalized = normalizeSubdir(pathValue);
  if (!normalized) return [];
  const parts = normalized.split('/').filter(Boolean);
  const result: string[] = [];
  for (let i = 1; i <= parts.length; i++) {
    result.push(parts.slice(0, i).join('/'));
  }
  return result;
}

export function normalizeWorkspaceComparePath(value: string | null | undefined): string {
  return (normalizeFolder(value) || '').replace(/\\/g, '/').replace(/\/+$/g, '');
}

export function workspaceCompareKey(value: string): string {
  return (/^[A-Za-z]:\//.test(value) || value.startsWith('//'))
    ? value.toLowerCase()
    : value;
}

export function relativeSubdirForWorkspacePath(root: string | null | undefined, targetPath: string | null | undefined): string | null {
  const normalizedRoot = normalizeWorkspaceComparePath(root);
  const normalizedTarget = normalizeWorkspaceComparePath(targetPath);
  if (!normalizedRoot || !normalizedTarget) return null;
  const rootKey = workspaceCompareKey(normalizedRoot);
  const targetKey = workspaceCompareKey(normalizedTarget);
  if (targetKey === rootKey) return '';
  const prefixKey = rootKey.endsWith('/') ? rootKey : `${rootKey}/`;
  if (!targetKey.startsWith(prefixKey)) return null;
  const prefixLength = normalizedRoot.endsWith('/') ? normalizedRoot.length : normalizedRoot.length + 1;
  return normalizeSubdir(normalizedTarget.slice(prefixLength));
}

export function replaceSubdirPrefix(value: string, oldPrefix: string, newPrefix: string): string {
  if (value === oldPrefix) return newPrefix;
  if (value.startsWith(`${oldPrefix}/`)) return `${newPrefix}${value.slice(oldPrefix.length)}`;
  return value;
}

export function removeSubdirPrefix(value: string, prefix: string): boolean {
  return value === prefix || value.startsWith(`${prefix}/`);
}

export function isPlainFileName(value: string): boolean {
  return !!value && !value.includes('/') && !value.includes('\\') && value !== '.' && value !== '..';
}

export function joinDeskPath(basePath: string, subdir: string, name: string): string {
  const separator = basePath.includes('\\') && !basePath.includes('/') ? '\\' : '/';
  const base = basePath.replace(/[\\/]+$/g, '');
  const parts = normalizeSubdir(subdir).split('/').filter(Boolean);
  return [base, ...parts, name].join(separator);
}
