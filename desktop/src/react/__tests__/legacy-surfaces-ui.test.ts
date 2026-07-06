// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState: Record<string, any> = {};
const mockHanaFetch = vi.fn();

vi.mock('../stores', () => ({
  useStore: {
    getState: () => mockState,
    setState: (patch: Record<string, any>) => {
      Object.assign(mockState, typeof patch === 'function' ? patch(mockState) : patch);
    },
  },
}));

vi.mock('../hooks/use-hana-fetch', () => ({
  hanaFetch: mockHanaFetch,
}));

describe('legacy surface visibility', () => {
  beforeEach(() => {
    vi.resetModules();
    mockHanaFetch.mockReset();
    Object.keys(mockState).forEach(key => delete mockState[key]);
    window.t = ((key: string) => key) as typeof window.t;
    window.i18n = {
      locale: 'zh-CN',
      defaultName: 'Hana',
      _data: {},
      _agentOverrides: {},
      load: vi.fn(async () => {}),
      setAgentOverrides: vi.fn(),
      t: ((key: string) => key) as typeof window.t,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('defaults to visible for old server identities and honors product hidden surfaces', async () => {
    const { isLegacySurfaceHidden } = await import('../services/legacy-surfaces');

    mockState.activeServerConnection = {};
    expect(isLegacySurfaceHidden('bridge')).toBe(false);

    mockState.activeServerConnection = {
      product: {
        id: 'learnos',
        hiddenLegacySurfaces: ['bridge'],
        showLegacySurfaces: false,
      },
    };
    expect(isLegacySurfaceHidden('bridge')).toBe(true);
    expect(isLegacySurfaceHidden('diary')).toBe(false);

    mockState.activeServerConnection.product.showLegacySurfaces = true;
    expect(isLegacySurfaceHidden('bridge')).toBe(false);
  });

  it('skips channel and dm preloads when both surfaces are hidden', async () => {
    mockState.activeServerConnection = {
      connectionId: 'local',
      product: {
        id: 'learnos',
        hiddenLegacySurfaces: ['channels', 'dm'],
        showLegacySurfaces: false,
      },
    };
    const { loadChannels } = await import('../stores/channel-actions');

    await loadChannels();

    expect(mockHanaFetch).not.toHaveBeenCalled();
    expect(mockState.channels).toEqual([]);
    expect(mockState.channelTotalUnread).toBe(0);
  });

  it('removes diary from slash commands only while the diary surface is hidden', async () => {
    (globalThis as Record<string, any>).window = {
      i18n: { locale: 'zh-CN' },
    };
    const { buildSlashCommands } = await import('../components/input/slash-commands');
    const t = (key: string) => key;
    const noop = async () => {};

    mockState.activeServerConnection = {
      product: {
        id: 'learnos',
        hiddenLegacySurfaces: ['diary'],
        showLegacySurfaces: false,
      },
    };
    expect(buildSlashCommands(t, noop, noop, noop).map(cmd => cmd.name)).not.toContain('diary');

    mockState.activeServerConnection.product.showLegacySurfaces = true;
    expect(buildSlashCommands(t, noop, noop, noop).map(cmd => cmd.name)).toContain('diary');
  });

  it('removes bridge and experiments settings tabs only while those surfaces are hidden', async () => {
    mockState.activeServerConnection = {
      product: {
        id: 'learnos',
        hiddenLegacySurfaces: ['bridge', 'experiments'],
        showLegacySurfaces: false,
      },
    };
    const { SettingsNav } = await import('../settings/SettingsNav');
    const { useSettingsStore } = await import('../settings/store');
    useSettingsStore.setState({ activeTab: 'agent', pluginSettingsTabs: [] } as never);

    const { rerender } = render(React.createElement(SettingsNav));

    expect(screen.queryByText('settings.tabs.bridge')).toBeNull();
    expect(screen.queryByText('settings.tabs.experiments')).toBeNull();

    mockState.activeServerConnection.product.showLegacySurfaces = true;
    rerender(React.createElement(SettingsNav));

    expect(screen.getByText('settings.tabs.bridge')).toBeTruthy();
    expect(screen.getByText('settings.tabs.experiments')).toBeTruthy();
  });
});
