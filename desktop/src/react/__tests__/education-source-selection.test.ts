import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LearnOSSourceMetadata } from '../../../../shared/learnos-sources';
import {
  createEducationSlice,
  type EducationSlice,
} from '../stores/education-slice';

const STORAGE_KEY = 'learnos-selected-source-ids-v1';

function createHarness() {
  let state: EducationSlice;
  const set = (
    partial: Partial<EducationSlice> | ((current: EducationSlice) => Partial<EducationSlice>),
  ) => {
    const patch = typeof partial === 'function' ? partial(state) : partial;
    state = { ...state, ...patch };
  };
  state = createEducationSlice(set);
  return {
    get state() {
      return state;
    },
  };
}

function source(
  sourceId: string,
  status: LearnOSSourceMetadata['status'] = 'ready',
  updatedAt = '2026-07-01T00:00:00.000Z',
): LearnOSSourceMetadata {
  return {
    schemaVersion: 1,
    sourceId,
    studentId: 'student_demo',
    title: sourceId,
    kind: 'text',
    status,
    tags: [],
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt,
  };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

describe('education source selection persistence', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('restores persisted ready sources and removes missing or non-ready ids', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify(['restored', 'missing', 'pending']));
    const harness = createHarness();

    harness.state.setEduSources([
      source('newer', 'ready', '2026-07-03T00:00:00.000Z'),
      source('restored', 'ready', '2026-07-01T00:00:00.000Z'),
      source('pending', 'pending', '2026-07-04T00:00:00.000Z'),
    ]);

    expect(harness.state.selectedSourceIds).toEqual(['restored']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['restored']));
  });

  it('selects and persists only the most recently updated ready source by default', () => {
    const harness = createHarness();

    harness.state.setEduSources([
      source('older', 'ready', '2026-07-01T00:00:00.000Z'),
      source('newest', 'ready', '2026-07-05T00:00:00.000Z'),
      source('pending-newer', 'pending', '2026-07-06T00:00:00.000Z'),
    ]);

    expect(harness.state.selectedSourceIds).toEqual(['newest']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['newest']));
  });

  it('preserves the missing-record state until a ready default becomes available', () => {
    const harness = createHarness();
    harness.state.setEduSources([source('pending', 'pending')]);

    expect(harness.state.selectedSourceIds).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();

    harness.state.setEduSources([source('now-ready', 'ready')]);
    expect(harness.state.selectedSourceIds).toEqual(['now-ready']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['now-ready']));
  });

  it('keeps a current ready selection ahead of a different persisted selection', () => {
    const harness = createHarness();
    harness.state.setEduSources([
      source('current', 'ready', '2026-07-05T00:00:00.000Z'),
      source('stored', 'ready', '2026-07-04T00:00:00.000Z'),
    ]);
    storage.setItem(STORAGE_KEY, JSON.stringify(['stored']));

    harness.state.setEduSources([
      source('current', 'ready', '2026-07-05T00:00:00.000Z'),
      source('stored', 'ready', '2026-07-06T00:00:00.000Z'),
    ]);

    expect(harness.state.selectedSourceIds).toEqual(['current']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['current']));
  });

  it('clears a selection when its source is no longer ready', () => {
    const harness = createHarness();
    harness.state.setEduSources([source('selected')]);

    harness.state.setEduSources([
      source('selected', 'error'),
      source('other-ready', 'ready', '2026-07-02T00:00:00.000Z'),
    ]);

    expect(harness.state.selectedSourceIds).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify([]));
  });

  it('selects new ready sources and ready transitions but never pending or error sources', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify([]));
    const harness = createHarness();
    harness.state.setEduSources([]);

    harness.state.upsertEduSource(source('pending', 'pending'));
    harness.state.upsertEduSource(source('error', 'error'));
    expect(harness.state.selectedSourceIds).toEqual([]);

    harness.state.upsertEduSource(source('pending', 'ready'));
    harness.state.upsertEduSource(source('new-ready', 'ready'));
    expect(harness.state.selectedSourceIds).toEqual(['pending', 'new-ready']);

    harness.state.upsertEduSource(source('pending', 'error'));
    expect(harness.state.selectedSourceIds).toEqual(['new-ready']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['new-ready']));
  });

  it('toggles only ready sources and persists each resulting selection', () => {
    const harness = createHarness();
    harness.state.setEduSources([
      source('ready'),
      source('pending', 'pending'),
    ]);

    harness.state.toggleSelectedSource('ready');
    expect(harness.state.selectedSourceIds).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify([]));

    harness.state.toggleSelectedSource('pending');
    expect(harness.state.selectedSourceIds).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify([]));

    harness.state.toggleSelectedSource('ready');
    expect(harness.state.selectedSourceIds).toEqual(['ready']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['ready']));
  });

  it('removes deleted sources from state and persisted selection', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify(['first', 'second']));
    const harness = createHarness();
    harness.state.setEduSources([source('first'), source('second')]);

    harness.state.removeEduSource('first');

    expect(harness.state.eduSources.map((item) => item.sourceId)).toEqual(['second']);
    expect(harness.state.selectedSourceIds).toEqual(['second']);
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(['second']));
  });

  it('keeps working when browser storage access throws', () => {
    vi.stubGlobal('window', Object.defineProperty({}, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage unavailable');
      },
    }));
    const harness = createHarness();

    expect(() => harness.state.setEduSources([source('ready')])).not.toThrow();
    expect(harness.state.selectedSourceIds).toEqual(['ready']);
    expect(() => harness.state.toggleSelectedSource('ready')).not.toThrow();
    expect(harness.state.selectedSourceIds).toEqual([]);
    expect(() => harness.state.removeEduSource('ready')).not.toThrow();
    expect(harness.state.eduSources).toEqual([]);
  });
});
