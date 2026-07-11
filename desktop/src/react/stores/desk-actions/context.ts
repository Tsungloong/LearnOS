import { useStore } from '../index';
    import type { DeskFile } from '../../types';
import { normalizeFolder, normalizeMountId, normalizeSubdir } from './paths';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

let deskLoadVersion = 0;
    const deskTreeLoadVersion = new Map<string, number>();

    export function invalidateDeskLoads(): void {
      deskLoadVersion += 1;
    }

    export function beginDeskLoad(): number {
      deskLoadVersion += 1;
      return deskLoadVersion;
    }

    export function isCurrentDeskLoad(version: number): boolean {
      return version === deskLoadVersion;
    }

    export function beginDeskTreeLoad(key: string): number {
      const version = (deskTreeLoadVersion.get(key) || 0) + 1;
      deskTreeLoadVersion.set(key, version);
      return version;
    }

    export function isCurrentDeskTreeLoad(key: string, version: number): boolean {
      return deskTreeLoadVersion.get(key) === version;
    }

    export function activeDeskMountId(s: ReturnType<typeof useStore.getState>, overrideMountId?: string | null): string | null {
  if (overrideMountId !== undefined) return normalizeMountId(overrideMountId);
  return normalizeMountId(s.deskWorkspaceMountId);
}

export function activeDeskRoot(s: ReturnType<typeof useStore.getState>, overrideDir?: string | null): string | undefined {
  return overrideDir !== undefined
    ? (overrideDir || undefined)
    : defaultDeskRoot(s);
}

export function defaultDeskRoot(s: ReturnType<typeof useStore.getState>): string | undefined {
  return normalizeFolder(s.deskBasePath)
    || normalizeFolder(s.selectedFolder)
    || normalizeFolder(s.homeFolder)
    || undefined;
}

function selectedDeskAgentId(s: ReturnType<typeof useStore.getState>): string | null {
  return typeof s.selectedAgentId === 'string' && s.selectedAgentId.trim()
    ? s.selectedAgentId.trim()
    : null;
}

export function addSelectedDeskAgentParam(params: URLSearchParams, s: ReturnType<typeof useStore.getState>): void {
  const agentId = selectedDeskAgentId(s);
  if (agentId) params.set('agentId', agentId);
}

export function selectedDeskAgentBody(s: ReturnType<typeof useStore.getState>): { agentId?: string } {
  const agentId = selectedDeskAgentId(s);
  return agentId ? { agentId } : {};
}

export function applyFilesForSubdir(subdir: string, files: DeskFile[]): void {
  const normalizedSubdir = normalizeSubdir(subdir);
  const st = useStore.getState();
  st.setDeskTreeFiles(normalizedSubdir, files);
  if (!normalizedSubdir) st.setDeskFiles(files);
}
