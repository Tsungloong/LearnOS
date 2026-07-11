// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { educationApi, useEducationData } from '../hooks/use-education-api';
import { useStore } from '../stores';

const meta = { pluginId: 'education-core', schemaVersion: 1 as const };

function mockSuccessfulEducationApi() {
  const spies = {
    fetchProfile: vi.spyOn(educationApi, 'fetchProfile').mockResolvedValue({
      studentId: 'self',
      profile: { marker: 'initial' },
      meta,
    }),
    fetchPaths: vi.spyOn(educationApi, 'fetchPaths').mockResolvedValue({ studentId: 'self', items: [], meta }),
    fetchSidecar: vi.spyOn(educationApi, 'fetchSidecar').mockResolvedValue({
      studentId: 'self',
      state: { events: [] },
      meta,
    }),
    listSources: vi.spyOn(educationApi, 'listSources').mockResolvedValue({ ok: true, studentId: 'self', items: [], meta: { count: 0 } } as any),
    listNotes: vi.spyOn(educationApi, 'listNotes').mockResolvedValue({ ok: true, studentId: 'self', notes: [], folders: [], meta: { count: 0 } } as any),
    listArtifacts: vi.spyOn(educationApi, 'listArtifacts').mockResolvedValue({ ok: true, studentId: 'self', items: [], meta: { count: 0 } } as any),
    fetchAssessments: vi.spyOn(educationApi, 'fetchAssessments').mockResolvedValue({
      studentId: 'self',
      items: [],
      resourcePacks: [],
      meta,
    }),
    fetchResourcePacks: vi.spyOn(educationApi, 'fetchResourcePacks').mockResolvedValue({
      studentId: 'self',
      items: [{ packId: 'pack-1', title: '真实资源建议' }],
      meta,
    }),
    fetchCourseWorkspace: vi.spyOn(educationApi, 'fetchCourseWorkspace').mockResolvedValue({
      ok: true,
      plugin: 'education-core',
      stored: true,
      courses: [],
      meta: { count: 0 },
    }),
  };
  return spies;
}

beforeEach(() => {
  useStore.setState({
    learningProfile: null,
    learningPaths: [],
    assessments: [],
    sidecarObservations: [],
    resourcePacks: [],
    courseWorkspace: null,
    eduSources: [],
    notes: [],
    noteFolders: [],
    artifacts: [],
    educationFetchState: 'idle',
    educationError: null,
    connected: true,
  } as never);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useEducationData', () => {
  it('waits for the server connection before loading education data', async () => {
    const spies = mockSuccessfulEducationApi();
    useStore.setState({ connected: false } as never);

    renderHook(() => useEducationData('self'));

    expect(spies.listSources).not.toHaveBeenCalled();

    act(() => {
      useStore.setState({ connected: true } as never);
    });

    await waitFor(() => {
      expect(spies.listSources).toHaveBeenCalledTimes(1);
      expect(useStore.getState().educationFetchState).toBe('ready');
    });
  });

  it('writes resource packs and reports a single endpoint failure as partial', async () => {
    const spies = mockSuccessfulEducationApi();
    spies.fetchPaths.mockRejectedValueOnce(new Error('paths unavailable'));

    renderHook(() => useEducationData('self'));

    await waitFor(() => {
      expect(useStore.getState().resourcePacks).toEqual([
        { packId: 'pack-1', title: '真实资源建议' },
      ]);
      expect(useStore.getState().educationFetchState).toBe('partial');
    });
    expect(useStore.getState().educationError).toContain('paths unavailable');
  });

  it('does not let a late refresh for the previous student overwrite newer state', async () => {
    const spies = mockSuccessfulEducationApi();
    let resolveOldProfile!: (value: any) => void;
    const oldProfile = new Promise<any>((resolve) => {
      resolveOldProfile = resolve;
    });
    spies.fetchProfile.mockImplementation((studentId = 'self') => {
      if (studentId === 'old-student') return oldProfile;
      return Promise.resolve({
        studentId,
        profile: { marker: 'new-result' },
        meta,
      });
    });

    const { rerender } = renderHook(
      ({ studentId }) => useEducationData(studentId),
      { initialProps: { studentId: 'old-student' } },
    );
    await waitFor(() => {
      expect(spies.fetchProfile).toHaveBeenCalledWith('old-student');
    });

    rerender({ studentId: 'new-student' });
    await waitFor(() => {
      expect(useStore.getState().learningProfile).toMatchObject({
        studentId: 'new-student',
        marker: 'new-result',
      });
      expect(useStore.getState().educationFetchState).toBe('ready');
    });

    await act(async () => {
      resolveOldProfile({
        studentId: 'old-student',
        profile: { marker: 'old-result' },
        meta,
      });
      await Promise.resolve();
    });

    expect(useStore.getState().learningProfile).toMatchObject({
      studentId: 'new-student',
      marker: 'new-result',
    });
  });
});
