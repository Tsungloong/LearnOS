import type { Model } from '../types';

export type ThinkingLevel = 'off' | 'auto' | 'low' | 'medium' | 'high' | 'xhigh';
export type ModelCatalogState = 'idle' | 'loading' | 'ready' | 'error';

export function normalizeThinkingLevel(level: ThinkingLevel): ThinkingLevel {
  return level === 'auto' ? 'medium' : level;
}

export interface ModelSlice {
  models: Model[];
  currentModel: { id: string; provider: string } | null;
  modelCatalogState: ModelCatalogState;
  modelCatalogError: string | null;
  thinkingLevel: ThinkingLevel;
  setModels: (models: Model[]) => void;
  setCurrentModel: (model: { id: string; provider: string } | null) => void;
  setModelCatalogState: (state: ModelCatalogState, error?: string | null) => void;
  setThinkingLevel: (level: ThinkingLevel) => void;
}

export const createModelSlice = (
  set: (partial: Partial<ModelSlice>) => void
): ModelSlice => ({
  models: [],
  currentModel: null,
  modelCatalogState: 'idle',
  modelCatalogError: null,
  thinkingLevel: 'medium',
  setModels: (models) => set({ models, modelCatalogState: 'ready', modelCatalogError: null }),
  setCurrentModel: (model) => set({ currentModel: model }),
  setModelCatalogState: (modelCatalogState, modelCatalogError = null) => set({
    modelCatalogState,
    modelCatalogError,
  }),
  setThinkingLevel: (level) => set({ thinkingLevel: normalizeThinkingLevel(level) }),
});
