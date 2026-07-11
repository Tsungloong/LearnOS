// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputArea } from '../components/InputArea';
import { AssistantMessage } from '../components/chat/AssistantMessage';
import { LearnOSWorkspace } from '../components/app/LearnOSWorkspace';
import { XING_PROMPT } from '../components/input/slash-commands';
import { useStore } from '../stores';
import type { LearnOSSourceRef } from '../../../../shared/learnos-sources';

const mocks = vi.hoisted(() => ({
  clearContent: vi.fn(),
  postLearnOSTurn: vi.fn(),
  hanaFetch: vi.fn(),
  wsSend: vi.fn(),
  getWebSocket: vi.fn(),
  searchSources: vi.fn(),
  openProviderModelSettings: vi.fn(),
  chatPageProps: vi.fn(),
  inputControlProps: vi.fn(),
  editorText: 'Explain QKV attention',
  editorHandleKeyDown: undefined as undefined | ((event: KeyboardEvent) => boolean),
}));

const sourceRef: LearnOSSourceRef = {
  sourceId: 'src_attention',
  chunkId: 'chk_attention_0',
  title: 'Attention Notes',
  kind: 'markdown',
  excerpt: 'QKV attention connects tokens.',
  confidence: 0.9,
  locator: '# Attention',
  anchor: {
    sourceId: 'src_attention',
    chunkId: 'chk_attention_0',
    startOffset: 0,
    endOffset: 32,
    heading: 'Attention',
    textHash: 'hash_attention',
  },
};

const historySourceRef: LearnOSSourceRef = {
  ...sourceRef,
  sourceId: 'src_history',
  chunkId: 'chk_history_0',
  title: 'History Notes',
  excerpt: 'Earlier material for the historical answer.',
  locator: '# Earlier lesson',
  anchor: {
    ...sourceRef.anchor,
    sourceId: 'src_history',
    chunkId: 'chk_history_0',
    heading: 'Earlier lesson',
    textHash: 'hash_history',
  },
};

function searchResponseFor(ref: LearnOSSourceRef, text: string, ordinal: number) {
  return {
    ok: true,
    results: [{
      source: {
        schemaVersion: 1,
        sourceId: ref.sourceId,
        studentId: 'self',
        title: ref.title,
        kind: ref.kind,
        status: 'ready',
        tags: [],
        createdAt: '2026-07-04T00:00:00.000Z',
        updatedAt: '2026-07-04T00:00:00.000Z',
      },
      chunk: {
        schemaVersion: 1,
        chunkId: ref.chunkId,
        sourceId: ref.sourceId,
        studentId: 'self',
        ordinal,
        text,
        excerpt: ref.excerpt,
        tokensEstimate: 8,
        anchor: ref.anchor,
        createdAt: '2026-07-04T00:00:00.000Z',
      },
      score: 2,
      ref,
    }],
  };
}

vi.mock('@tiptap/react', () => ({
  useEditor: (options?: {
    editorProps?: {
      handleKeyDown?: (_view: unknown, event: KeyboardEvent) => boolean;
    };
  }) => {
    mocks.editorHandleKeyDown = (event: KeyboardEvent) => (
      options?.editorProps?.handleKeyDown?.(null, event) ?? false
    );
    const chain: Record<string, unknown> = {};
    chain.clearContent = vi.fn(() => chain);
    chain.deleteRange = vi.fn(() => chain);
    chain.insertContent = vi.fn(() => chain);
    chain.focus = vi.fn(() => chain);
    chain.run = vi.fn();
    return {
      commands: {
        focus: vi.fn(),
        clearContent: mocks.clearContent,
        scrollIntoView: vi.fn(),
        setContent: vi.fn(),
        insertContent: vi.fn(),
      },
      chain: () => chain,
      getText: () => mocks.editorText,
      getJSON: () => ({
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: mocks.editorText }],
        }],
      }),
      state: { tr: { setMeta: vi.fn(() => ({})) } },
      view: { dispatch: vi.fn() },
      on: vi.fn((event: string, handler: () => void) => {
        if (event === 'update') {
          queueMicrotask(handler);
        }
      }),
      off: vi.fn(),
    };
  },
  EditorContent: () => React.createElement('div', { 'data-testid': 'editor' }),
}));

vi.mock('@tiptap/starter-kit', () => ({
  default: { configure: () => ({}) },
}));

vi.mock('@tiptap/extension-placeholder', () => ({
  default: { configure: () => ({}) },
}));

vi.mock('../components/input/extensions/skill-badge', () => ({
  SkillBadge: {},
}));

vi.mock('../hooks/use-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../hooks/use-config', () => ({
  fetchConfig: vi.fn(async () => ({})),
}));

vi.mock('../hooks/use-hana-fetch', () => ({
  hanaFetch: (path: string, opts?: RequestInit) => mocks.hanaFetch(path, opts),
  hanaUrl: (path: string) => `http://127.0.0.1:3210${path}`,
}));

vi.mock('../hooks/use-education-api', () => ({
  educationApi: {
    postLearnOSTurn: (body: Record<string, unknown>) => mocks.postLearnOSTurn(body),
    searchSources: (body: Record<string, unknown>) => mocks.searchSources(body),
  },
  useEducationData: () => ({ refresh: vi.fn() }),
}));

vi.mock('../stores/session-actions', () => ({
  ensureSession: vi.fn(async () => true),
  loadSessions: vi.fn(),
}));

vi.mock('../stores/desk-actions', () => ({
  loadDeskFiles: vi.fn(),
  searchDeskFiles: vi.fn(async () => []),
  toggleJianSidebar: vi.fn(),
}));

vi.mock('../services/websocket', () => ({
  getWebSocket: () => mocks.getWebSocket(),
}));

vi.mock('../MainContent', () => ({
  attachFilesFromPaths: vi.fn(),
}));

vi.mock('../components/input/SlashCommandMenu', () => ({
  SlashCommandMenu: () => null,
}));

vi.mock('../components/input/FileMentionMenu', () => ({
  FileMentionMenu: () => null,
}));

vi.mock('../components/input/InputStatusBars', () => ({
  InputStatusBars: () => null,
}));

vi.mock('../components/input/InputContextRow', () => ({
  InputContextRow: () => null,
}));

vi.mock('../components/input/InputControlBar', () => ({
  InputControlBar: ({
    canSend,
    onSend,
    showAudioInput,
  }: {
    canSend: boolean;
    onSend: () => void;
    showAudioInput?: boolean;
  }) => {
    mocks.inputControlProps({ canSend, showAudioInput });
    return React.createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'send',
        disabled: !canSend,
        onClick: onSend,
      },
      'send',
    );
  },
}));

vi.mock('../hooks/use-slash-items', () => ({
  useSkillSlashItems: () => [],
}));

vi.mock('../utils/paste-upload-feedback', () => ({
  notifyPasteUploadFailure: vi.fn(),
}));

vi.mock('../services/stream-resume', () => ({
  replayStreamResume: vi.fn(),
  isStreamResumeRebuilding: () => null,
  isStreamScopedMessage: () => false,
  updateSessionStreamMeta: vi.fn(),
}));

vi.mock('../utils/screenshot', () => ({
  takeScreenshot: vi.fn(),
}));

vi.mock('../components/app/LearnOSSourcesPanel', () => ({
  LearnOSSourcesPanel: () => <div>Sources Panel</div>,
}));

vi.mock('../components/app/LearnOSStudioPanel', () => ({
  LearnOSStudioPanel: () => <div>Studio Panel</div>,
}));

vi.mock('../components/app/LearnOSSidecarPanel', () => ({
  LearnOSSidecarPanel: () => <div>Sidecar Panel</div>,
}));

vi.mock('../components/app/LearnOSTeacherTeam', () => ({
  LearnOSTeacherTeam: () => <div>Teacher Team</div>,
}));

vi.mock('../components/app/ChatPage', () => ({
  ChatPage: (props: Record<string, unknown>) => {
    mocks.chatPageProps(props);
    return <div>Chat Page</div>;
  },
}));

vi.mock('../utils/model-settings-navigation', () => ({
  openProviderModelSettings: () => mocks.openProviderModelSettings(),
}));

function seedLearnOSSession() {
  useStore.setState({
    currentSessionPath: '/session/learnos.jsonl',
    currentTab: 'chat',
    connected: true,
    pendingNewSession: false,
    streamingSessions: [],
    inlineErrors: {},
    attachedFiles: [],
    attachedFilesBySession: { '/session/learnos.jsonl': [] },
    docContextAttached: false,
    quoteCandidate: null,
    quotedSelections: [],
    quotedSelection: null,
    models: [{
      id: 'deepseek-chat',
      provider: 'deepseek',
      name: 'DeepSeek Chat',
      input: ['text'],
      isCurrent: true,
    }],
    modelCatalogState: 'ready',
    modelCatalogError: null,
    educationFetchState: 'ready',
    educationError: null,
    sessionModelsByPath: {},
    previewItems: [],
    previewOpen: false,
    chatSessions: {},
    serverPort: 3210,
    serverToken: null,
    modelSwitching: false,
    eduSources: [{
      schemaVersion: 1,
      sourceId: 'src_attention',
      studentId: 'self',
      title: 'Attention Notes',
      kind: 'markdown',
      status: 'ready',
      tags: [],
      createdAt: '2026-07-04T00:00:00.000Z',
      updatedAt: '2026-07-04T00:00:00.000Z',
    }],
    selectedSourceIds: ['src_attention'],
    activeSourceId: null,
    activeSourceRef: null,
    lastTurnRefs: [],
  } as never);
  useStore.getState().clearSession('/session/learnos.jsonl');
  useStore.getState().initSession('/session/learnos.jsonl', [], false);
}

describe('LearnOS grounded chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.editorText = 'Explain QKV attention';
    mocks.editorHandleKeyDown = undefined;
    window.t = ((key: string) => key) as typeof window.t;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    window.platform = {} as typeof window.platform;
    mocks.hanaFetch.mockResolvedValue(new Response(JSON.stringify({
      models: { vision_enabled: false, vision: null },
    }), { status: 200 }));
    mocks.postLearnOSTurn.mockResolvedValue({
      ok: true,
      result: {
        sourceContext: {
          sourceIds: ['src_attention'],
          refs: [sourceRef],
          injected: true,
        },
      },
    });
    mocks.getWebSocket.mockReturnValue({ send: mocks.wsSend, readyState: WebSocket.OPEN });
    mocks.searchSources.mockResolvedValue(
      searchResponseFor(sourceRef, '# Attention\nQKV attention connects tokens.', 0),
    );
    seedLearnOSSession();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends selected LearnOS sources through /learnos/turn and stores returned refs before chat send', async () => {
    render(<InputArea requireConfiguredModel />);

    await waitFor(() => {
      expect(screen.getByTestId('send')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => {
      expect(mocks.clearContent).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(mocks.postLearnOSTurn).toHaveBeenCalledTimes(1);
    });
    expect(mocks.postLearnOSTurn).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Explain QKV attention',
      sessionPath: '/session/learnos.jsonl',
      sourceIds: ['src_attention'],
    }));
    await waitFor(() => {
      expect(mocks.wsSend).toHaveBeenCalledTimes(1);
    });
    expect(useStore.getState().lastTurnRefs).toEqual([sourceRef]);
  });

  it.each([
    ['empty_results', '没有在已选材料中找到相关依据'],
    ['no_session_path', '研学会话尚未就绪'],
    ['bus_unavailable', '学习材料暂时无法加入本轮对话'],
  ])('keeps the draft and does not send when grounding is skipped: %s', async (skippedReason, message) => {
    mocks.postLearnOSTurn.mockResolvedValueOnce({
      ok: true,
      result: {
        sourceContext: {
          sourceIds: ['src_attention'],
          refs: [],
          injected: false,
          skippedReason,
        },
      },
    });

    render(<InputArea />);

    await waitFor(() => expect(screen.getByTestId('send')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => expect(mocks.postLearnOSTurn).toHaveBeenCalledTimes(1));
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
    expect(useStore.getState().lastTurnRefs).toEqual([]);
    expect(useStore.getState().toasts.at(-1)?.text).toContain(message);
  });

  it('keeps the draft and does not send when grounding preparation fails', async () => {
    mocks.postLearnOSTurn.mockRejectedValueOnce(new Error('route unavailable'));

    render(<InputArea />);

    await waitFor(() => expect(screen.getByTestId('send')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => expect(mocks.postLearnOSTurn).toHaveBeenCalledTimes(1));
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
    expect(useStore.getState().toasts.at(-1)?.text).toContain('暂时无法验证材料依据');
  });

  it('does not inject source context when the chat connection is unavailable', async () => {
    mocks.getWebSocket.mockReturnValueOnce(null);

    render(<InputArea />);

    await waitFor(() => expect(screen.getByTestId('send')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => {
      expect(useStore.getState().toasts.at(-1)?.text).toContain('对话服务尚未连接');
    });
    expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
  });

  it('keeps the draft and explains how to recover when no chat model is configured', async () => {
    useStore.setState({ models: [] } as never);

    render(<InputArea />);

    await waitFor(() => expect(screen.getByTestId('send')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => {
      expect(useStore.getState().toasts.at(-1)?.text).toContain('尚未配置对话模型');
    });
    expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
  });

  it('keeps the LearnOS composer mounted but disables send for an unavailable session model', async () => {
    useStore.setState({
      sessionModelsByPath: {
        '/session/learnos.jsonl': { id: 'removed-model', provider: 'missing-provider' },
      },
    } as never);

    render(<InputArea requireConfiguredModel />);

    await waitFor(() => expect(screen.getByTestId('send')).toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));
    expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
  });

  it.each(['idle', 'loading', 'error'] as const)(
    'fails closed with a stale model snapshot while the catalog is %s',
    async (modelCatalogState) => {
      useStore.setState({
        modelCatalogState,
        modelCatalogError: modelCatalogState === 'error' ? 'catalog unavailable' : null,
      } as never);

      render(<InputArea requireConfiguredModel />);

      await waitFor(() => expect(screen.getByTestId('send')).toBeDisabled());
      const preventDefault = vi.fn();
      mocks.editorHandleKeyDown?.({
        key: 'Enter',
        shiftKey: false,
        defaultPrevented: false,
        isComposing: false,
        preventDefault,
      } as unknown as KeyboardEvent);

      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
      expect(mocks.wsSend).not.toHaveBeenCalled();
      expect(mocks.clearContent).not.toHaveBeenCalled();
    },
  );

  it('grounds /xing before sending and preserves the draft when grounding fails', async () => {
    mocks.editorText = '/xing';
    mocks.postLearnOSTurn.mockResolvedValueOnce({
      ok: true,
      result: {
        sourceContext: {
          sourceIds: ['src_attention'],
          refs: [],
          injected: false,
          skippedReason: 'empty_results',
        },
      },
    });

    render(<InputArea requireConfiguredModel />);

    await waitFor(() => expect(screen.getByTestId('send')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('send'));

    await waitFor(() => expect(mocks.postLearnOSTurn).toHaveBeenCalledTimes(1));
    expect(mocks.postLearnOSTurn).toHaveBeenCalledWith(expect.objectContaining({
      message: XING_PROMPT,
      sessionPath: '/session/learnos.jsonl',
      sourceIds: ['src_attention'],
    }));
    expect(mocks.wsSend).not.toHaveBeenCalled();
    expect(mocks.clearContent).not.toHaveBeenCalled();
  });

  it('hides native voice input in LearnOS until audio grounding exists', async () => {
    useStore.setState({
      models: [{
        id: 'audio-model',
        provider: 'audio-provider',
        name: 'Audio Model',
        isCurrent: true,
        audio: true,
        audioTransport: 'openai-input-audio',
        audioTransportSupported: true,
      }],
      modelCatalogState: 'ready',
    } as never);

    render(<InputArea requireConfiguredModel />);

    await waitFor(() => expect(mocks.inputControlProps).toHaveBeenCalled());
    expect(mocks.inputControlProps.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({
      showAudioInput: false,
    }));
  });

  it('shows the model read failure even when an old current model remains cached', () => {
    useStore.setState({
      modelCatalogState: 'error',
      modelCatalogError: 'catalog unavailable',
    } as never);

    render(<LearnOSWorkspace />);

    expect(screen.getByRole('heading', { name: '暂时无法确认回答模型' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新读取模型列表' })).toBeInTheDocument();
  });

  it('keeps dialog in the middle and explains the missing model before send', () => {
    useStore.setState({
      models: [],
      modelCatalogState: 'ready',
      modelCatalogError: null,
      sessionModelsByPath: {},
    } as never);

    render(<LearnOSWorkspace />);

    expect(screen.getByRole('complementary', { name: '学习材料' })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: '研学对话' })).toHaveTextContent('Chat Page');
    expect(screen.getByRole('complementary', { name: '回答依据' })).toHaveTextContent('Sidecar Panel');
    expect(screen.getByRole('heading', { name: '材料已就绪，还差一个回答模型' })).toBeInTheDocument();
    expect(screen.getByText('当前环境尚未配置回答模型，暂时无法发送提问。你输入的内容会保留。')).toBeInTheDocument();
    expect(screen.queryByText('Studio Panel')).not.toBeInTheDocument();
    expect(mocks.chatPageProps).toHaveBeenCalledWith(expect.objectContaining({
      inputSurface: 'desktop',
      regionPrefix: 'learnos-',
      requireConfiguredModel: true,
    }));

    fireEvent.click(screen.getByRole('button', { name: '配置回答模型' }));
    expect(mocks.openProviderModelSettings).toHaveBeenCalledTimes(1);
  });

  it('keeps workshop and teaching team behind secondary view controls', () => {
    render(<LearnOSWorkspace />);

    expect(screen.getByText('Chat Page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '工坊' }));
    expect(screen.getByText('Studio Panel')).toBeInTheDocument();
    expect(screen.getByText('Chat Page')).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: '教学团队' }));
    expect(screen.getByText('Teacher Team')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '研学对话' }));
    expect(screen.getByText('Chat Page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '研学对话' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps citation chips bound to their own assistant messages', () => {
    const unrelatedGlobalRef: LearnOSSourceRef = {
      ...sourceRef,
      sourceId: 'src_global',
      chunkId: 'chk_global_0',
      title: 'Unrelated Global Notes',
      locator: '# Global slot',
      anchor: {
        ...sourceRef.anchor,
        sourceId: 'src_global',
        chunkId: 'chk_global_0',
        heading: 'Global slot',
        textHash: 'hash_global',
      },
    };
    useStore.setState({
      agents: [],
      agentName: 'LearnOS',
      agentYuan: 'hanako',
      streamingSessions: [],
      selectedMessageIdsBySession: {},
      lastTurnRefs: [unrelatedGlobalRef],
      activeSourceId: null,
      activeSourceRef: null,
    } as never);

    render(
      <>
        <AssistantMessage
          showAvatar={false}
          sessionPath="/session/learnos.jsonl"
          readOnly
          message={{
            id: 'assistant-history',
            role: 'assistant',
            timestamp: Date.now() - 1,
            blocks: [{ type: 'text', html: '<p>Historical answer.</p>' }],
            learnOSSourceRefs: [historySourceRef],
          }}
        />
        <AssistantMessage
          showAvatar={false}
          sessionPath="/session/learnos.jsonl"
          readOnly
          isLatestAssistantMessage
          message={{
            id: 'assistant-latest',
            role: 'assistant',
            timestamp: Date.now(),
            blocks: [{ type: 'text', html: '<p>Latest answer.</p>' }],
            learnOSSourceRefs: [sourceRef],
          }}
        />
        <AssistantMessage
          showAvatar={false}
          sessionPath="/session/learnos.jsonl"
          readOnly
          message={{
            id: 'assistant-no-refs',
            role: 'assistant',
            timestamp: Date.now() + 1,
            blocks: [{ type: 'text', html: '<p>Answer without evidence.</p>' }],
          }}
        />
      </>,
    );

    const groups = screen.getAllByRole('group', { name: '本条回答的依据' });
    expect(groups).toHaveLength(2);
    const historyChip = within(groups[0]).getByRole('button', {
      name: /History Notes.*# Earlier lesson/,
    });
    expect(historyChip).toHaveTextContent('[1]');
    expect(within(groups[1]).getByRole('button', {
      name: /Attention Notes.*# Attention/,
    })).toHaveTextContent('[1]');
    const chipNamesBeforeGlobalChange = groups.map((group) => (
      within(group).getByRole('button').getAttribute('aria-label')
    ));
    expect(document.querySelector('[data-message-id="assistant-no-refs"] .learnos-citation-chips')).toBeNull();
    expect(screen.queryByRole('button', { name: /Unrelated Global Notes/ })).not.toBeInTheDocument();

    fireEvent.click(historyChip);

    expect(useStore.getState().activeSourceId).toBe('src_history');
    expect(useStore.getState().activeSourceRef).toEqual(historySourceRef);

    act(() => {
      useStore.setState({ lastTurnRefs: [sourceRef] } as never);
    });

    const groupsAfterGlobalChange = screen.getAllByRole('group', { name: '本条回答的依据' });
    expect(groupsAfterGlobalChange).toHaveLength(2);
    expect(groupsAfterGlobalChange.map((group) => (
      within(group).getByRole('button').getAttribute('aria-label')
    ))).toEqual(chipNamesBeforeGlobalChange);
    expect(screen.getByRole('button', { name: /History Notes.*# Earlier lesson/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unrelated Global Notes/ })).not.toBeInTheDocument();
  });

  it('loads and highlights only the exact clicked citation chunk', async () => {
    useStore.setState({
      activeSourceId: 'src_attention',
      activeSourceRef: sourceRef,
      lastTurnRefs: [sourceRef],
    } as never);

    const { container } = render(<LearnOSWorkspace />);

    expect(screen.queryByText('Studio Panel')).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: '研学对话' })).toHaveTextContent('Chat Page');
    const evidencePanel = screen.getByRole('complementary', { name: '回答依据' });
    expect(await screen.findByText('Attention Notes')).toBeInTheDocument();
    expect(within(evidencePanel).getByText('Attention Notes')).toBeInTheDocument();
    expect(await screen.findByText(/QKV attention connects tokens/)).toBeInTheDocument();
    expect(mocks.searchSources).toHaveBeenCalledWith(expect.objectContaining({
      sourceIds: ['src_attention'],
      chunkIds: ['chk_attention_0'],
      limit: 1,
    }));
    expect(container.querySelector('[data-chunk-id="chk_attention_0"]')).toHaveClass('hit');

    fireEvent.click(screen.getByRole('button', { name: /返回学习工作台/ }));

    expect(useStore.getState().activeSourceId).toBeNull();
    expect(useStore.getState().activeSourceRef).toBeNull();
    expect(screen.getByText('Chat Page')).toBeInTheDocument();
    expect(within(evidencePanel).getByText('Sidecar Panel')).toBeInTheDocument();
  });

  it('falls back without exact-hit styling when the cited chunk no longer exists', async () => {
    const nearbyRef: LearnOSSourceRef = {
      ...sourceRef,
      chunkId: 'chk_attention_1',
      excerpt: 'Nearby context about attention heads.',
      locator: '# Multi-head attention',
      anchor: {
        ...sourceRef.anchor,
        chunkId: 'chk_attention_1',
        heading: 'Multi-head attention',
        textHash: 'hash_attention_nearby',
      },
    };
    mocks.searchSources
      .mockResolvedValueOnce({ ok: true, results: [] })
      .mockResolvedValueOnce(searchResponseFor(
        nearbyRef,
        '# Multi-head attention\nNearby context about attention heads.',
        1,
      ));
    useStore.setState({
      activeSourceId: 'src_attention',
      activeSourceRef: sourceRef,
      lastTurnRefs: [sourceRef],
    } as never);

    const { container } = render(<LearnOSWorkspace />);

    expect(await screen.findByText('原引用位置已变化，已定位到相近段落。')).toBeInTheDocument();
    expect(await screen.findByText(/Nearby context about attention heads/)).toBeInTheDocument();
    expect(mocks.searchSources).toHaveBeenCalledTimes(2);
    expect(mocks.searchSources.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      chunkIds: ['chk_attention_0'],
    }));
    expect(mocks.searchSources.mock.calls[1]?.[0]).not.toHaveProperty('chunkIds');
    expect(mocks.searchSources.mock.calls[1]?.[0]).not.toHaveProperty('minScore');
    expect(container.querySelector('.learnos-reader-chunk.hit')).toBeNull();
  });
});
