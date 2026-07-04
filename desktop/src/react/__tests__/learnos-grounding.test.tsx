// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputArea } from '../components/InputArea';
import { AssistantMessage } from '../components/chat/AssistantMessage';
import { LearnOSWorkspace } from '../components/app/LearnOSWorkspace';
import { useStore } from '../stores';
import type { LearnOSSourceRef } from '../../../../shared/learnos-sources';

const mocks = vi.hoisted(() => ({
  clearContent: vi.fn(),
  postLearnOSTurn: vi.fn(),
  hanaFetch: vi.fn(),
  wsSend: vi.fn(),
  searchSources: vi.fn(),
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

vi.mock('@tiptap/react', () => ({
  useEditor: () => {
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
      getText: () => 'Explain QKV attention',
      getJSON: () => ({
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: 'Explain QKV attention' }],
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
  getWebSocket: vi.fn(() => ({ send: mocks.wsSend })),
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
  }: {
    canSend: boolean;
    onSend: () => void;
  }) => React.createElement(
    'button',
    {
      type: 'button',
      'data-testid': 'send',
      disabled: !canSend,
      onClick: onSend,
    },
    'send',
  ),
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
  ChatPage: () => <div>Chat Page</div>,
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
    lastTurnRefs: [],
  } as never);
  useStore.getState().clearSession('/session/learnos.jsonl');
  useStore.getState().initSession('/session/learnos.jsonl', [], false);
}

describe('LearnOS grounded chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    mocks.searchSources.mockResolvedValue({
      ok: true,
      results: [{
        source: {
          schemaVersion: 1,
          sourceId: 'src_attention',
          studentId: 'self',
          title: 'Attention Notes',
          kind: 'markdown',
          status: 'ready',
          tags: [],
          createdAt: '2026-07-04T00:00:00.000Z',
          updatedAt: '2026-07-04T00:00:00.000Z',
        },
        chunk: {
          schemaVersion: 1,
          chunkId: 'chk_attention_0',
          sourceId: 'src_attention',
          studentId: 'self',
          ordinal: 0,
          text: '# Attention\nQKV attention connects tokens.',
          excerpt: 'QKV attention connects tokens.',
          tokensEstimate: 8,
          anchor: sourceRef.anchor,
          createdAt: '2026-07-04T00:00:00.000Z',
        },
        score: 2,
        ref: sourceRef,
      }],
    });
    seedLearnOSSession();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends selected LearnOS sources through /learnos/turn and stores returned refs before chat send', async () => {
    render(<InputArea />);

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

  it('renders citation chips and clicking a chip activates its source', () => {
    useStore.setState({
      agents: [],
      agentName: 'LearnOS',
      agentYuan: 'hanako',
      streamingSessions: [],
      selectedMessageIdsBySession: {},
      lastTurnRefs: [sourceRef],
      activeSourceId: null,
    } as never);

    render(
      <AssistantMessage
        showAvatar={false}
        sessionPath="/session/learnos.jsonl"
        isLatestAssistantMessage
        message={{
          id: 'assistant-1',
          role: 'assistant',
          timestamp: Date.now(),
          blocks: [{ type: 'text', html: '<p>QKV connects tokens.</p>' }],
        }}
      />,
    );

    const chip = screen.getByRole('button', { name: /Attention Notes/ });
    expect(chip).toHaveTextContent('[1]');

    fireEvent.click(chip);

    expect(useStore.getState().activeSourceId).toBe('src_attention');
  });

  it('switches the LearnOS middle column to the reader for active citation sources', async () => {
    useStore.setState({
      activeSourceId: 'src_attention',
      lastTurnRefs: [sourceRef],
    } as never);

    render(<LearnOSWorkspace />);

    expect(screen.queryByText('Studio Panel')).not.toBeInTheDocument();
    expect(await screen.findByText('Attention Notes')).toBeInTheDocument();
    expect(await screen.findByText(/QKV attention connects tokens/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Back to Studio/ }));

    expect(useStore.getState().activeSourceId).toBeNull();
    expect(screen.getByText('Studio Panel')).toBeInTheDocument();
  });
});
