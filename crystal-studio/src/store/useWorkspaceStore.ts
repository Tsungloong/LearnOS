import { create } from 'zustand';
import type { SourceAsset, WorkspaceStage } from '../types/source';

interface WorkspaceState {
  sources: SourceAsset[];
  activeSourceId: string | null;
  currentStage: WorkspaceStage;
  theme: 'light' | 'dark';
  
  // Actions
  setSources: (sources: SourceAsset[]) => void;
  addSource: (source: SourceAsset) => void;
  updateSource: (id: string, updates: Partial<SourceAsset>) => void;
  setActiveSource: (id: string | null) => void;
  setWorkspaceStage: (stage: WorkspaceStage) => void;
  toggleTheme: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  sources: [],
  activeSourceId: null,
  currentStage: 'STANDARD',
  theme: 'dark', // default to dark per user preference, but toggleable

  setSources: (sources) => set({ sources }),
  addSource: (source) => set((state) => ({ sources: [...state.sources, source] })),
  updateSource: (id, updates) => set((state) => ({
    sources: state.sources.map((s) => (s.id === id ? { ...s, ...updates } : s) as SourceAsset),
  })),
  setActiveSource: (id) => set({ activeSourceId: id }),
  setWorkspaceStage: (stage) => set({ currentStage: stage }),
  toggleTheme: () => set((state) => {
    const nextTheme = state.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', nextTheme);
    return { theme: nextTheme };
  }),
}));
