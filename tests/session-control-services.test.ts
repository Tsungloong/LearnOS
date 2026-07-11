import { describe, expect, it, vi } from 'vitest';
import {
  SessionPermissionControlService,
  type SessionPermissionEntry,
  type SessionPermissionControlPorts,
} from '../core/session-coordinator/permissions.ts';
import {
  SessionThinkingLevelService,
  type SessionThinkingLevelPorts,
} from '../core/session-coordinator/thinking-level-control.ts';

function createPermissionHarness() {
  const liveEntries = new Map<string, SessionPermissionEntry>();
  const hibernatedEntries = new Map<string, SessionPermissionEntry>();
  const events: string[] = [];
  let currentSessionPath: string | null = null;
  let storedDefault = 'ask';
  const preferences = {
    getSessionPermissionModeDefault: vi.fn(() => storedDefault),
    setSessionPermissionModeDefault: vi.fn((mode: string) => {
      events.push('persist-default');
      storedDefault = mode;
      return mode;
    }),
  };
  const ports: SessionPermissionControlPorts = {
    getCurrentSessionPath: () => currentSessionPath,
    getLiveEntry: sessionPath => liveEntries.get(sessionPath),
    getHibernatedEntry: sessionPath => hibernatedEntries.get(sessionPath),
    getPreferences: () => preferences,
    writeSessionMeta: vi.fn(() => { events.push('persist-session'); }),
    emitEvent: vi.fn(event => { events.push(String(event.type)); }),
    emitDevLog: vi.fn(() => { events.push('dev-log'); }),
  };
  return {
    service: new SessionPermissionControlService(ports),
    ports,
    events,
    liveEntries,
    hibernatedEntries,
    preferences,
    setCurrentSessionPath: (sessionPath: string | null) => { currentSessionPath = sessionPath; },
  };
}

describe('SessionPermissionControlService', () => {
  it('owns and consumes a one-shot pending mode', () => {
    const harness = createPermissionHarness();

    harness.service.replacePendingMode('read_only');

    expect(harness.service.resolveInitialMode()).toBe('read_only');
    expect(harness.service.resolveInitialMode()).toBe('ask');
  });

  it('does not change runtime or pending policy when default persistence fails', () => {
    const harness = createPermissionHarness();
    harness.preferences.setSessionPermissionModeDefault.mockImplementationOnce(() => {
      throw new Error('preferences unavailable');
    });

    expect(() => harness.service.setPendingPermissionMode('read_only'))
      .toThrow('preferences unavailable');
    expect(harness.service.getDefaultMode()).toBe('ask');
    expect(harness.service.capturePendingMode()).toBeNull();
    expect(harness.ports.emitEvent).not.toHaveBeenCalled();
  });

  it('submits persistence before mutating a scoped session or emitting events', () => {
    const harness = createPermissionHarness();
    const entry = { permissionMode: 'ask', accessMode: 'operate', planMode: false };
    harness.liveEntries.set('/session/a.jsonl', entry);
    harness.setCurrentSessionPath('/session/a.jsonl');

    const result = harness.service.setPermissionMode('read_only');

    expect(result).toEqual({ ok: true, mode: 'read_only', enabled: true });
    expect(entry).toMatchObject({
      permissionMode: 'read_only',
      accessMode: 'read_only',
      planMode: true,
    });
    expect(harness.events).toEqual([
      'persist-session',
      'permission_mode',
      'access_mode',
      'plan_mode',
      'dev-log',
    ]);
  });

  it('does not mutate or emit when session persistence submission throws', () => {
    const harness = createPermissionHarness();
    const entry = { permissionMode: 'ask', accessMode: 'operate', planMode: false };
    harness.liveEntries.set('/session/a.jsonl', entry);
    vi.mocked(harness.ports.writeSessionMeta).mockImplementationOnce(() => {
      throw new Error('queue unavailable');
    });

    expect(() => harness.service.setSessionPermissionMode('/session/a.jsonl', 'read_only'))
      .toThrow('queue unavailable');
    expect(entry).toEqual({ permissionMode: 'ask', accessMode: 'operate', planMode: false });
    expect(harness.ports.emitEvent).not.toHaveBeenCalled();
  });
});

describe('SessionThinkingLevelService', () => {
  it('commits before changing live thinking state and emitting metadata', async () => {
    const entry = {
      thinkingLevel: 'medium',
      session: {
        model: { id: 'test-model' },
        setThinkingLevel: vi.fn(),
      },
    };
    const events: string[] = [];
    const ports: SessionThinkingLevelPorts = {
      getCurrentSessionPath: () => '/session/a.jsonl',
      getLiveEntry: () => entry,
      getHibernatedEntry: () => null,
      getDefaultThinkingLevel: () => 'medium',
      getModels: () => ({ resolveThinkingLevel: (level: string) => `resolved:${level}` }),
      writeSessionMeta: vi.fn(async () => { events.push('persist'); }),
      emitMetadataUpdated: vi.fn(() => { events.push('emit'); }),
    };
    const service = new SessionThinkingLevelService(ports);

    await service.setSessionThinkingLevel('/session/a.jsonl', 'high');

    expect(events).toEqual(['persist', 'emit']);
    expect(entry.thinkingLevel).toBe('high');
    expect(entry.session.setThinkingLevel).toHaveBeenCalledWith('resolved:high');
  });

  it('keeps live thinking state unchanged when persistence rejects', async () => {
    const entry = {
      thinkingLevel: 'medium',
      session: { model: { id: 'test-model' }, setThinkingLevel: vi.fn() },
    };
    const service = new SessionThinkingLevelService({
      getCurrentSessionPath: () => '/session/a.jsonl',
      getLiveEntry: () => entry,
      getHibernatedEntry: () => null,
      getDefaultThinkingLevel: () => 'medium',
      getModels: () => ({ resolveThinkingLevel: (level: string) => level }),
      writeSessionMeta: vi.fn(async () => { throw new Error('disk unavailable'); }),
      emitMetadataUpdated: vi.fn(),
    });

    await expect(service.setSessionThinkingLevel('/session/a.jsonl', 'high'))
      .rejects.toThrow('disk unavailable');
    expect(entry.thinkingLevel).toBe('medium');
    expect(entry.session.setThinkingLevel).not.toHaveBeenCalled();
  });
});
