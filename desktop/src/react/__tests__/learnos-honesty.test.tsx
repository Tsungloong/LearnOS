// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LearnOSSourcesPanel, mapAssessmentToRadarData } from '../components/app/LearnOSSourcesPanel';
import { useStore } from '../stores';

const mocks = vi.hoisted(() => ({
  fetchCourseWorkspace: vi.fn(),
}));

vi.mock('../hooks/use-education-api', () => ({
  educationApi: {
    fetchCourseWorkspace: (...args: unknown[]) => mocks.fetchCourseWorkspace(...args),
  },
}));

describe('LearnOS honesty', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      learningProfile: { studentId: 'self' },
      assessments: [],
      courseWorkspace: null,
      eduSources: [],
      selectedSourceIds: [],
      activeSourceId: null,
      toasts: [],
    } as never);
    mocks.fetchCourseWorkspace.mockResolvedValue({
      ok: true,
      spaces: [{
        id: 'course-demo',
        title: 'Demo Course',
        index: {
          files: [{ path: 'week1.md', title: 'Week 1', summary: 'Intro' }],
        },
      }],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('maps assessment tags and aspects to six radar dimensions', () => {
    expect(mapAssessmentToRadarData([
      { current: { aspect: 'quiz', masteryScore: 0.7 } },
      { current: { tag: 'hands-on lab', masteryUpdates: [{ mastery: 0.4 }] } },
      { current: { aspect: 'unknown', masteryScore: 1 } },
    ])).toEqual({
      concept: 0,
      quiz: 70,
      analogy: 0,
      practical: 40,
      reflection: 0,
      debate: 0,
    });
  });

  it('shows an empty radar state instead of a fake polygon when all values are zero', () => {
    render(<LearnOSSourcesPanel />);

    expect(screen.getByText('完成研学互动后生成掌握度画像')).toBeInTheDocument();
    expect(document.querySelector('.data-polygon')).not.toBeInTheDocument();
  });

  it('renders a space selector with the default library option', async () => {
    render(<LearnOSSourcesPanel />);

    expect(await screen.findByLabelText('learnos-space-select')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '我的文献库' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Demo Course' })).toBeInTheDocument();
  });
});
