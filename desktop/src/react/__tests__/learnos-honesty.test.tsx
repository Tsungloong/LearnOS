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

describe('LearnOS 真实数据显示', () => {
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
      plugin: 'education-core',
      stored: true,
      courses: [{
        courseId: 'course-demo',
        title: 'Demo Course',
        status: 'draft',
        fileCount: 1,
        updatedAt: '2026-07-10T00:00:00.000Z',
      }],
      meta: { count: 1 },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('把评估标签与维度映射到六维雷达图', () => {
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

  it('无掌握度数据时显示空状态而非虚构多边形', () => {
    render(<LearnOSSourcesPanel />);

    expect(screen.getByText('完成研学互动后生成掌握度画像')).toBeInTheDocument();
    expect(document.querySelector('.data-polygon')).not.toBeInTheDocument();
  });

  it('课程列表响应能在空间选择器显示真实课程选项', async () => {
    render(<LearnOSSourcesPanel />);

    expect(await screen.findByLabelText('learnos-space-select')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '我的文献库' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Demo Course' })).toHaveValue('course-demo');
  });
});
