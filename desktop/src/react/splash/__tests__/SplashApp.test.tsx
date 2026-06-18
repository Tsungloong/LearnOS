/**
 * @vitest-environment jsdom
 */

import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SplashApp } from '../SplashApp';

describe('SplashApp', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('locale unavailable');
    }));
    vi.stubGlobal('hana', {
      getAvatarPath: vi.fn(async () => null),
      getSplashInfo: vi.fn(async () => null),
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('cycles Goethe startup lines without the animated flower icon', async () => {
    vi.useFakeTimers();
    render(<SplashApp />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('亲爱的朋友')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('亲爱的朋友');
    expect(document.body).not.toHaveTextContent('一切理论都是灰色的');

    act(() => {
      vi.advanceTimersByTime(3400);
    });
    expect(screen.getByText('一切理论都是灰色的')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3400);
    });
    expect(screen.getByText('而生命之树常青')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3400);
    });
    expect(screen.getByText('亲爱的朋友')).toBeInTheDocument();

    expect(document.querySelector('.splash-sakura')).toBeNull();
    expect(document.body).not.toHaveTextContent(/Hanako|HanaAgent/);
  });
});
