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
}));

vi.mock('../hooks/use-education-api', () => ({
  educationApi: {
    listNotes: (...args: unknown[]) => mocks.listNotes(...args),
    createNote: (...args: unknown[]) => mocks.createNote(...args),
    updateNote: (...args: unknown[]) => mocks.updateNote(...args),
    deleteNote: (...args: unknown[]) => mocks.deleteNote(...args),
    postLearnOSTurn: (...args: unknown[]) => mocks.postLearnOSTurn(...args),
  },
}));

describe('LearnOS Studio notes persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      selectedSourceIds: [],
      learningProfile: { studentId: 'self' },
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
  });

  it('calls deleteNote when deleting a card', async () => {
    render(<LearnOSStudioPanel />);

    expect(await screen.findByText('Loaded note')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /delete loaded note/i }));

    await waitFor(() => {
      expect(mocks.deleteNote).toHaveBeenCalledWith('note_aaaaaaaaaaaaaaaa', 'self');
    });
  });
});
