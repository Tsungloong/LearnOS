// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatTranscript } from '../../components/chat/ChatTranscript';
import { UserMessage } from '../../components/chat/UserMessage';
import { useStore } from '../../stores';
import type { ChatListItem } from '../../stores/chat-types';

const replayMock = vi.fn(async (_sessionPath: string, _message: unknown, _replacementText?: string) => true);

const groundedSourceRef = {
  sourceId: 'source-grounded',
  chunkId: 'chunk-grounded',
  title: 'Grounded notes',
  kind: 'markdown' as const,
  excerpt: 'Evidence for this answer.',
  confidence: 0.97,
  anchor: {
    sourceId: 'source-grounded',
    chunkId: 'chunk-grounded',
    startOffset: 0,
    endOffset: 25,
    textHash: 'hash-grounded',
  },
};

vi.mock('../../stores/message-turn-actions', () => ({
  replayLatestUserMessage: (sessionPath: string, message: unknown, replacementText?: string) =>
    replayMock(sessionPath, message, replacementText),
}));

describe('UserMessage Codex-style actions', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(window, {
      t: (key: string) => ({
        'common.me': '我',
        'common.copyText': '复制文本',
        'common.regenerate': '重新生成',
        'common.edit': '编辑',
        'common.cancel': '取消',
        'common.confirm': '确认',
      }[key] || key),
    });
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => undefined) },
    });
    useStore.setState({
      userAvatarUrl: null,
      userName: '小黎',
      selectedIdsBySession: {},
      streamingSessions: [],
      chatSessions: {
        '/session/a.jsonl': {
          hasMore: false,
          loadingMore: false,
          items: [
            { type: 'message', data: { id: 'u1', role: 'user', text: '旧消息', textHtml: '<p>旧消息</p>' } },
          ],
        },
      },
    } as never);
  });

  it('shows regenerate and edit controls only for the latest user message', () => {
    const message = { id: 'u1', role: 'user' as const, text: '旧消息', textHtml: '<p>旧消息</p>', timestamp: new Date(2026, 4, 7, 5, 42).getTime() };

    render(
      <UserMessage
        message={message}
        showAvatar={false}
        sessionPath="/session/a.jsonl"
        isLatestUserMessage
      />,
    );

    expect(screen.getByTitle('复制文本')).toBeInTheDocument();
    expect(screen.getByTitle('重新生成')).toBeInTheDocument();
    expect(screen.getByTitle('编辑')).toBeInTheDocument();
    expect(screen.getByText('05:42')).toBeInTheDocument();
  });

  it('keeps the timestamp available for older user messages without latest-turn controls', () => {
    const message = { id: 'u1', role: 'user' as const, text: '旧消息', textHtml: '<p>旧消息</p>', timestamp: new Date(2026, 4, 7, 5, 42).getTime() };

    render(
      <UserMessage
        message={message}
        showAvatar={false}
        sessionPath="/session/a.jsonl"
        isLatestUserMessage={false}
      />,
    );

    expect(screen.getByText('05:42')).toBeInTheDocument();
    expect(screen.queryByTitle('复制文本')).not.toBeInTheDocument();
    expect(screen.queryByTitle('重新生成')).not.toBeInTheDocument();
    expect(screen.queryByTitle('编辑')).not.toBeInTheDocument();
  });

  it('submits inline edits through the latest-turn replay action', async () => {
    const message = { id: 'u1', sourceEntryId: 'entry-u1', role: 'user' as const, text: '旧消息', textHtml: '<p>旧消息</p>' };

    render(
      <UserMessage
        message={message}
        showAvatar={false}
        sessionPath="/session/a.jsonl"
        isLatestUserMessage
      />,
    );

    fireEvent.click(screen.getByTitle('编辑'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '新消息' } });
    fireEvent.click(screen.getByTitle('确认'));

    expect(replayMock).toHaveBeenCalledWith('/session/a.jsonl', message, '新消息');
  });

  it('keeps copy and time but hides replay and edit for the user paired with a grounded latest assistant', () => {
    const items: ChatListItem[] = [
      {
        type: 'message',
        data: {
          id: 'u-grounded',
          role: 'user',
          text: 'Ground this answer',
          textHtml: '<p>Ground this answer</p>',
          timestamp: new Date(2026, 4, 7, 5, 42).getTime(),
        },
      },
      {
        type: 'message',
        data: {
          id: 'a-grounded',
          role: 'assistant',
          blocks: [{ type: 'text', html: '<p>Grounded answer</p>' }],
          learnOSSourceRefs: [groundedSourceRef],
          timestamp: new Date(2026, 4, 7, 5, 43).getTime(),
        },
      },
    ];

    const { container } = render(
      <ChatTranscript items={items} sessionPath="/session/a.jsonl" />,
    );
    const userGroup = container.querySelector('[data-message-id="u-grounded"]') as HTMLElement;

    expect(within(userGroup).getByTitle(window.t('common.copyText'))).toBeInTheDocument();
    expect(within(userGroup).getByText('05:42')).toBeInTheDocument();
    expect(within(userGroup).queryByTitle(window.t('common.regenerate'))).not.toBeInTheDocument();
    expect(within(userGroup).queryByTitle(window.t('common.edit'))).not.toBeInTheDocument();
  });

  it('uses the current transcript pair so an older citation and global refs do not block an ordinary latest turn', () => {
    useStore.setState({ lastTurnRefs: [groundedSourceRef] } as never);
    const items: ChatListItem[] = [
      {
        type: 'message',
        data: {
          id: 'u-older',
          role: 'user',
          text: 'Older question',
          textHtml: '<p>Older question</p>',
        },
      },
      {
        type: 'message',
        data: {
          id: 'a-older-grounded',
          role: 'assistant',
          blocks: [{ type: 'text', html: '<p>Older grounded answer</p>' }],
          learnOSSourceRefs: [groundedSourceRef],
        },
      },
      {
        type: 'message',
        data: {
          id: 'u-latest-ordinary',
          sourceEntryId: 'entry-u-latest-ordinary',
          role: 'user',
          text: 'Latest ordinary question',
          textHtml: '<p>Latest ordinary question</p>',
        },
      },
      {
        type: 'message',
        data: {
          id: 'a-latest-ordinary',
          role: 'assistant',
          blocks: [{ type: 'text', html: '<p>Latest ordinary answer</p>' }],
        },
      },
    ];

    const { container } = render(
      <ChatTranscript items={items} sessionPath="/session/a.jsonl" />,
    );
    const latestUserGroup = container.querySelector('[data-message-id="u-latest-ordinary"]') as HTMLElement;

    expect(within(latestUserGroup).getByTitle(window.t('common.copyText'))).toBeInTheDocument();
    expect(within(latestUserGroup).getByTitle(window.t('common.regenerate'))).toBeInTheDocument();
    expect(within(latestUserGroup).getByTitle(window.t('common.edit'))).toBeInTheDocument();
  });
});
