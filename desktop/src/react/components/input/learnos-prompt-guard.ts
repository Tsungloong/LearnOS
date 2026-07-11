import { educationApi } from '../../hooks/use-education-api';
import { useStore, type StoreState } from '../../stores';
import type {
  LearnOSSourceRef,
  LearnOSTurnSourceContext,
} from '../../../../../shared/learnos-sources';
import { normalizeLearnOSSourceRefs } from '../../../../../shared/learnos-message-citations';

function extractTurnSourceContext(value: unknown): LearnOSTurnSourceContext | null {
  const context = (value as {
    result?: { sourceContext?: Partial<LearnOSTurnSourceContext> | null };
  } | null)?.result?.sourceContext;
  if (!context || !Array.isArray(context.sourceIds)) return null;
  const skippedReason = context.skippedReason;
  return {
    sourceIds: context.sourceIds.filter((id): id is string => typeof id === 'string'),
    refs: normalizeLearnOSSourceRefs(context.refs),
    injected: context.injected === true,
    ...(skippedReason ? { skippedReason } : {}),
  };
}

function groundingFailureText(reason?: LearnOSTurnSourceContext['skippedReason']): string {
  switch (reason) {
    case 'empty_results':
      return '没有在已选材料中找到相关依据。请换一种问法，或调整勾选的材料。';
    case 'no_session_path':
      return '研学会话尚未就绪，问题未发送。请稍后重试。';
    case 'bus_unavailable':
      return '学习材料暂时无法加入本轮对话，问题未发送。请稍后重试。';
    case 'no_ready_sources':
      return '已选材料尚未准备完成，问题未发送。请等待解析完成。';
    default:
      return '暂时无法验证材料依据，问题未发送。请稍后重试。';
  }
}

export function hasReadyLearnOSModel(state: StoreState): boolean {
  if (state.modelCatalogState !== 'ready') return false;
  const sessionModel = state.currentSessionPath
    ? state.sessionModelsByPath[state.currentSessionPath]
    : undefined;
  return sessionModel
    ? state.models.some((model) => (
      model.id === sessionModel.id && model.provider === sessionModel.provider
    ))
    : state.models.some((model) => model.isCurrent);
}

function modelUnavailableText(state: StoreState): string {
  if (state.modelCatalogState === 'error') {
    return '模型列表读取失败，问题未发送。请重新读取后再试。';
  }
  if (state.modelCatalogState !== 'ready') {
    return '正在确认回答模型，问题未发送。请稍后重试。';
  }
  const sessionModel = state.currentSessionPath
    ? state.sessionModelsByPath[state.currentSessionPath]
    : undefined;
  if (sessionModel) {
    return '当前会话绑定的回答模型已不可用，问题未发送。请到设置中重新选择。';
  }
  return '尚未配置对话模型，问题未发送。请先在设置中添加模型。';
}

export interface LearnOSPromptPreparation {
  ok: boolean;
  active: boolean;
  sourceRefs: LearnOSSourceRef[];
}

export async function prepareLearnOSPromptForSend({
  requireConfiguredModel,
  message,
  sessionPath,
  transportAvailable,
}: {
  requireConfiguredModel: boolean;
  message: string;
  sessionPath: string;
  transportAvailable: boolean;
}): Promise<LearnOSPromptPreparation> {
  const state = useStore.getState();
  const sourceIds = [...state.selectedSourceIds];
  const active = requireConfiguredModel
    || (state.currentTab === 'chat' && sourceIds.length > 0);

  if (!active) {
    state.setLastTurnRefs([]);
    return { ok: true, active: false, sourceRefs: [] };
  }

  if (!hasReadyLearnOSModel(state)) {
    state.setLastTurnRefs([]);
    state.addToast(modelUnavailableText(state), 'warning', 7000, {
      dedupeKey: 'learnos-model-unavailable',
    });
    return { ok: false, active: true, sourceRefs: [] };
  }

  if (!transportAvailable) {
    state.setLastTurnRefs([]);
    state.addToast('对话服务尚未连接，问题未发送。请稍后重试。', 'warning', 7000, {
      dedupeKey: 'learnos-websocket-unavailable',
    });
    return { ok: false, active: true, sourceRefs: [] };
  }

  if (sourceIds.length === 0) {
    state.setLastTurnRefs([]);
    state.addToast(groundingFailureText('no_ready_sources'), 'warning', 7000, {
      dedupeKey: 'learnos-grounding-no_ready_sources',
    });
    return { ok: false, active: true, sourceRefs: [] };
  }

  try {
    const turn = await educationApi.postLearnOSTurn({
      studentId: 'self',
      message,
      sessionPath,
      sourceIds,
    });
    const sourceContext = extractTurnSourceContext(turn);
    if (!sourceContext?.injected || sourceContext.refs.length === 0) {
      useStore.getState().setLastTurnRefs([]);
      useStore.getState().addToast(
        groundingFailureText(sourceContext?.skippedReason),
        'warning',
        7000,
        { dedupeKey: `learnos-grounding-${sourceContext?.skippedReason || 'unknown'}` },
      );
      return { ok: false, active: true, sourceRefs: [] };
    }
    useStore.getState().setLastTurnRefs(sourceContext.refs);
    return { ok: true, active: true, sourceRefs: [...sourceContext.refs] };
  } catch (error) {
    console.warn('[learnos] failed to prepare source context', error);
    useStore.getState().setLastTurnRefs([]);
    useStore.getState().addToast(groundingFailureText(), 'warning', 7000, {
      dedupeKey: 'learnos-grounding-request-failed',
    });
    return { ok: false, active: true, sourceRefs: [] };
  }
}
