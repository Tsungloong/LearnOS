import { requestBus } from './definitions';
import type {
  HanaAgentCreateInput,
  HanaAgentUpdateInput,
  HanaEventBus,
  HanaGenerateImageInput,
  HanaGenerateMediaInput,
  HanaGenerateVideoInput,
  HanaMediaModelRef,
  HanaMediaProviderFilter,
  HanaModelSampleInput,
  HanaSessionCreateInput,
  HanaSessionListFilter,
  HanaSessionSendInput,
  HanaSessionTurnContext,
  HanaSessionUpdateInput,
  HanaTranscribeAudioInput,
  HanaTranscribeAudioResult,
  HanaUsageEventMeta,
  HanaUsageLedgerEntry,
  HanaUsageListFilter,
  HanaUsageListResult,
} from './types/runtime';
import type {
  HanaTaskRecord,
  HanaTaskRegisterInput,
  HanaTaskSchedule,
  HanaTaskScheduleInput,
  HanaTaskUpdateInput,
} from './types/tasks';

function pluginIdFromContext(ctx: { pluginId?: string | null }): string | null {
  return typeof ctx.pluginId === 'string' && ctx.pluginId.length > 0 ? ctx.pluginId : null;
}

function withOwnerPlugin<T extends Record<string, unknown>>(
  ctx: { pluginId?: string | null },
  input: T,
): T {
  const pluginId = pluginIdFromContext(ctx);
  if (!pluginId || input.ownerPluginId) return input;
  return { ...input, ownerPluginId: pluginId };
}

function withContextMetadata(
  ctx: { pluginId?: string | null },
  context: HanaSessionTurnContext | null | undefined,
): HanaSessionTurnContext | null | undefined {
  if (!context) return context;
  const pluginId = pluginIdFromContext(ctx);
  if (!pluginId) return context;
  return {
    ...context,
    metadata: {
      pluginId,
      ...(context.metadata || {}),
    },
  };
}

export function createSession(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaSessionCreateInput = {},
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'session:create', withOwnerPlugin(ctx, { ...input }), options);
}

export function getSession(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  sessionPath: string,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'session:get', { sessionPath }, options);
}

export function listSessions(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  filter: HanaSessionListFilter = {},
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'session:list', filter, options);
}

export function updateSession(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  sessionPath: string,
  patch: HanaSessionUpdateInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'session:update', { sessionPath, ...withOwnerPlugin(ctx, { ...patch }) }, options);
}

export function sendSessionMessage(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  sessionPath: string,
  input: HanaSessionSendInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'session:send', {
    ...input,
    sessionPath,
    context: withContextMetadata(ctx, input.context),
  }, options);
}

export function subscribeSessionEvents(
  ctx: { bus?: Pick<HanaEventBus, 'subscribe'> | null },
  sessionPath: string,
  handler: (event: unknown, meta: { sessionPath: string | null }) => void,
): () => void {
  if (!ctx.bus || typeof ctx.bus.subscribe !== 'function') {
    throw new Error('plugin bus subscribe unavailable');
  }
  return ctx.bus.subscribe((event, scopedSessionPath) => {
    handler(event, { sessionPath: scopedSessionPath || null });
  }, { sessionPath });
}

export function listAgents(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  filter: { ownerPluginId?: string; includePluginPrivate?: boolean } = {},
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'agent:list', filter, options);
}

export function getAgentProfile(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  agentId: string,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'agent:profile', { agentId }, options);
}

export function createAgent(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaAgentCreateInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'agent:create', withOwnerPlugin(ctx, { ...input }), options);
}

export function updateAgent(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  agentId: string,
  patch: HanaAgentUpdateInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'agent:update', { agentId, ...withOwnerPlugin(ctx, { ...patch }) }, options);
}

export function sampleText(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaModelSampleInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'model:sample-text', {
    ...input,
    ...(pluginIdFromContext(ctx) ? { pluginId: pluginIdFromContext(ctx) } : {}),
  }, options);
}

export function listMediaProviders(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  filter: HanaMediaProviderFilter = {},
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'provider:media-providers', filter, options);
}

export function resolveMediaModel(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  ref: HanaMediaModelRef,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'provider:resolve-media-model', ref, options);
}

export function generateImage(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaGenerateImageInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'media:generate-image', {
    ...input,
    ...(pluginIdFromContext(ctx) ? { pluginId: pluginIdFromContext(ctx) } : {}),
  }, options);
}

export function generateVideo(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaGenerateVideoInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'media:generate-video', {
    ...input,
    ...(pluginIdFromContext(ctx) ? { pluginId: pluginIdFromContext(ctx) } : {}),
  }, options);
}

export function generateMedia(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaGenerateMediaInput,
  options?: Record<string, unknown>,
): Promise<unknown> {
  return requestBus(ctx, 'media:generate', {
    ...input,
    ...(pluginIdFromContext(ctx) ? { pluginId: pluginIdFromContext(ctx) } : {}),
  }, options);
}

export function transcribeAudio(
  ctx: { pluginId?: string | null; bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaTranscribeAudioInput,
  options?: Record<string, unknown>,
): Promise<HanaTranscribeAudioResult> {
  return requestBus(ctx, 'media:transcribe-audio', {
    ...input,
    ...(pluginIdFromContext(ctx) ? { pluginId: pluginIdFromContext(ctx) } : {}),
  }, options).then(normalizeTranscribeAudioResult);
}

function normalizeTranscribeAudioResult(result: unknown): HanaTranscribeAudioResult {
  if (result && typeof result === 'object' && (result as any).ok === true
    && Object.prototype.hasOwnProperty.call(result, 'transcription')) {
    return result as HanaTranscribeAudioResult;
  }
  return { ok: true, transcription: result };
}

export function listUsageEntries(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  filter: HanaUsageListFilter = {},
  options?: Record<string, unknown>,
): Promise<HanaUsageListResult> {
  return requestBus<HanaUsageListResult, HanaUsageListFilter>(ctx, 'usage:list', filter, options);
}

export function subscribeUsageEvents(
  ctx: { bus?: Pick<HanaEventBus, 'subscribe'> | null },
  handler: (entry: HanaUsageLedgerEntry, meta: HanaUsageEventMeta) => void,
): () => void {
  if (!ctx.bus || typeof ctx.bus.subscribe !== 'function') {
    throw new Error('plugin bus subscribe unavailable');
  }
  return ctx.bus.subscribe((event, sessionPath) => {
    if (!event || typeof event !== 'object') return;
    const typed = event as { type?: unknown; entry?: unknown };
    if (typed.type !== 'llm_usage') return;
    handler(typed.entry as HanaUsageLedgerEntry, { sessionPath });
  }, { types: ['llm_usage'] });
}

export function registerTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaTaskRegisterInput,
): Promise<{ ok: true }> {
  return requestBus(ctx, 'task:register', input);
}

export function updateTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaTaskUpdateInput,
): Promise<{ ok: true; task: HanaTaskRecord }> {
  return requestBus(ctx, 'task:update', input);
}

export function completeTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  taskId: string,
  result?: unknown,
): Promise<{ ok: true; task: HanaTaskRecord }> {
  return requestBus(ctx, 'task:complete', { taskId, result });
}

export function failTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  taskId: string,
  error: unknown,
): Promise<{ ok: true; task: HanaTaskRecord }> {
  return requestBus(ctx, 'task:fail', { taskId, error });
}

export function cancelTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  taskId: string,
  reason?: string,
): Promise<{ result: string; canceled: boolean }> {
  return requestBus(ctx, 'task:cancel', { taskId, reason });
}

export function scheduleTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  input: HanaTaskScheduleInput,
): Promise<{ ok: true; schedule: HanaTaskSchedule }> {
  return requestBus(ctx, 'task:schedule', input);
}

export function unscheduleTask(
  ctx: { bus?: Pick<HanaEventBus, 'request'> | null },
  scheduleId: string,
): Promise<{ ok: true; removed: boolean }> {
  return requestBus(ctx, 'task:unschedule', { scheduleId });
}
