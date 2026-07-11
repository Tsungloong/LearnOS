// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LearnOSStudioPanel } from '../components/app/LearnOSStudioPanel';
import { useStore } from '../stores';

const mocks = vi.hoisted(() => ({
  listNotes: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
  postLearnOSTurn: vi.fn(),
  generateStudioCard: vi.fn(),
  runDebate: vi.fn(),
}));

vi.mock('../hooks/use-education-api', () => ({
  educationApi: {
    listNotes: (...args: unknown[]) => mocks.listNotes(...args),
    createNote: (...args: unknown[]) => mocks.createNote(...args),
    updateNote: (...args: unknown[]) => mocks.updateNote(...args),
    deleteNote: (...args: unknown[]) => mocks.deleteNote(...args),
    postLearnOSTurn: (...args: unknown[]) => mocks.postLearnOSTurn(...args),
    generateStudioCard: (...args: unknown[]) => mocks.generateStudioCard(...args),
    runDebate: (...args: unknown[]) => mocks.runDebate(...args),
  },
}));

describe('LearnOS Studio notes persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      selectedSourceIds: [],
      eduSources: [],
      learningProfile: {
        studentId: 'self',
        mastery: { concept: 41, quiz: 36, analogy: 29, practical: 24, debate: 28 },
      },
      notes: [],
      noteFolders: [],
      artifacts: [],
      toasts: [],
    } as never);
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { cancel: vi.fn(), speak: vi.fn() },
    });
    mocks.listNotes.mockResolvedValue({
      ok: true,
      studentId: 'self',
      folders: [],
      notes: [{
        schemaVersion: 1,
        noteId: 'note_aaaaaaaaaaaaaaaa',
        studentId: 'self',
        folderId: null,
        title: 'Loaded note',
        content: 'Loaded content',
        type: 'general',
        createdAt: '2026-07-04T00:00:00.000Z',
        updatedAt: '2026-07-04T00:00:00.000Z',
      }],
    });
    mocks.createNote.mockResolvedValue({
      ok: true,
      studentId: 'self',
      note: {
        schemaVersion: 1,
        noteId: 'note_bbbbbbbbbbbbbbbb',
        studentId: 'self',
        folderId: null,
        title: 'New card',
        content: 'New body',
        type: 'general',
        createdAt: '2026-07-04T00:00:01.000Z',
        updatedAt: '2026-07-04T00:00:01.000Z',
      },
    });
    mocks.deleteNote.mockResolvedValue({ ok: true, studentId: 'self', deleted: true });
    mocks.postLearnOSTurn.mockResolvedValue({ ok: true });
    mocks.generateStudioCard.mockImplementation(async (request: { kind: 'quiz' | 'analogy' | 'practical' }) => ({
      ok: true,
      card: {
        title: `Generated ${request.kind}`,
        content: `Generated ${request.kind} content`,
        type: request.kind,
      },
    }));
    mocks.runDebate.mockResolvedValue({
      ok: true,
      studentId: 'self',
      artifact: {
        schemaVersion: 1,
        artifactId: 'art_aaaaaaaaaaaaaaaa',
        studentId: 'self',
        kind: 'debate',
        title: 'attention',
        payload: {
          topic: 'attention',
          rounds: [
            { role: 'lan', text: '岚引用 QKV attention connects tokens 立论。' },
            { role: 'yu', text: '隅质疑材料只说 connects tokens，边界不足。' },
          ],
          sourceRefs: [],
        },
        sourceIds: ['src_attention'],
        sourceRefs: [],
        createdAt: '2026-07-04T00:00:02.000Z',
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads and renders persisted notes on mount', async () => {
    render(<LearnOSStudioPanel />);

    expect(mocks.listNotes).toHaveBeenCalledWith('self');
    expect(await screen.findByText('Loaded note')).toBeInTheDocument();
    expect(screen.getByText('Loaded content')).toBeInTheDocument();
  });

  it('calls createNote when adding a card', async () => {
    render(<LearnOSStudioPanel />);

    fireEvent.click(screen.getByRole('button', { name: /新建笔记卡片/i }));
    fireEvent.change(screen.getByPlaceholderText(/标题|鏍囬|title/i), {
      target: { value: 'New card' },
    });
    fireEvent.change(screen.getByPlaceholderText(/内容|鍐呭|content/i), {
      target: { value: 'New body' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保存|淇濆瓨|save/i }));

    await waitFor(() => {
      expect(mocks.createNote).toHaveBeenCalledWith(expect.objectContaining({
        studentId: 'self',
        title: 'New card',
        content: 'New body',
        type: 'general',
      }));
    });
    expect(await screen.findByText('New card')).toBeInTheDocument();
    expect(useStore.getState().learningProfile?.mastery).toEqual({
      concept: 41,
      quiz: 36,
      analogy: 29,
      practical: 24,
      debate: 28,
    });
    expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
    expect(useStore.getState().toasts.at(-1)?.text).toBe(
      '笔记已保存。这是学习活动，尚未进行掌握度评估。',
    );
  });

  it.each(['quiz', 'analogy', 'practical'] as const)(
    'keeps mastery unchanged after generating a %s activity card',
    async (kind) => {
      useStore.setState({
        selectedSourceIds: ['src_attention'],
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
        notes: [{
          schemaVersion: 1,
          noteId: 'note_aaaaaaaaaaaaaaaa',
          studentId: 'self',
          folderId: null,
          title: 'Loaded note',
          content: 'Loaded content',
          type: 'general',
          createdAt: '2026-07-04T00:00:00.000Z',
          updatedAt: '2026-07-04T00:00:00.000Z',
        }],
      } as never);

      render(<LearnOSStudioPanel />);

      const loadedCard = (await screen.findByText('Loaded note')).closest('.note-card-item');
      expect(loadedCard).not.toBeNull();
      fireEvent.click(loadedCard!);
      const buttonName = kind === 'quiz' ? /自测 Quiz/ : kind === 'analogy' ? /类比图/ : /实操 Sandbox/;
      fireEvent.click(screen.getByRole('button', { name: buttonName }));

      await waitFor(() => {
        expect(mocks.generateStudioCard).toHaveBeenCalledWith(expect.objectContaining({ kind }));
        expect(screen.getByText(`Generated ${kind}`)).toBeInTheDocument();
      });
      expect(useStore.getState().learningProfile?.mastery).toEqual({
        concept: 41,
        quiz: 36,
        analogy: 29,
        practical: 24,
        debate: 28,
      });
      expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
      expect(useStore.getState().toasts.at(-1)?.text).toBe(
        '学习卡片已生成。这是学习活动，尚未进行掌握度评估。',
      );
    },
  );

  it('calls deleteNote when deleting a card', async () => {
    render(<LearnOSStudioPanel />);

    expect(await screen.findByText('Loaded note')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /delete loaded note/i }));

    await waitFor(() => {
      expect(mocks.deleteNote).toHaveBeenCalledWith('note_aaaaaaaaaaaaaaaa', 'self');
    });
  });

  it('calls runDebate and renders returned rounds for ready selected sources', async () => {
    useStore.setState({
      selectedSourceIds: ['src_attention'],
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
    } as never);

    render(<LearnOSStudioPanel />);

    fireEvent.change(screen.getByPlaceholderText(/随时插话/), {
      target: { value: 'attention' },
    });
    fireEvent.click(screen.getByRole('button', { name: /开始辩论/ }));

    await waitFor(() => {
      expect(mocks.runDebate).toHaveBeenCalledWith(expect.objectContaining({
        studentId: 'self',
        topic: 'attention',
        sourceIds: ['src_attention'],
        userStance: 'attention',
      }));
    });
    expect(await screen.findByText(/岚引用 QKV attention/)).toBeInTheDocument();
    expect(await screen.findByText(/隅质疑材料/)).toBeInTheDocument();
    expect(useStore.getState().learningProfile?.mastery).toEqual({
      concept: 41,
      quiz: 36,
      analogy: 29,
      practical: 24,
      debate: 28,
    });
    expect(mocks.postLearnOSTurn).not.toHaveBeenCalled();
    expect(useStore.getState().toasts.at(-1)?.text).toBe(
      '辩论已完成。这是学习活动，尚未进行掌握度评估。',
    );
  });

  it('disables debate input and shows source requirement when no ready source is selected', () => {
    render(<LearnOSStudioPanel />);

    expect(screen.getByText('需先勾选已解析的学习材料')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/随时插话/)).toBeDisabled();
    expect(screen.getByRole('button', { name: /开始辩论/ })).toBeDisabled();
  });
});
