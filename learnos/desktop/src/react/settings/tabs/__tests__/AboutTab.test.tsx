/**
 * @vitest-environment jsdom
 */

import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import appIconUrl from '../../../../icon.png';

import { AboutTab } from '../AboutTab';

afterEach(() => {
  cleanup();
});

describe('AboutTab', () => {
  it('presents LearnOS attribution and license without upstream brand links', () => {
    render(<AboutTab />);

    expect(screen.getByAltText('LearnOS')).toHaveAttribute('src', appIconUrl);
    expect(screen.getByText('LearnOS')).toBeTruthy();
    expect(screen.getByText('个性化教学智能体系统')).toBeTruthy();
    expect(screen.getByText('Apache License 2.0')).toBeTruthy();
    expect(screen.getByText('基于 Apache 2.0 许可的开源能力改造。')).toBeTruthy();
    expect(screen.getByText('查看 Apache 2.0 许可全文')).toBeTruthy();

    const body = document.body.textContent || '';
    expect(body).not.toContain('HanaAgent');
    expect(body).not.toContain('Hanako');
    expect(body).not.toContain('GitHub');
    expect(body).not.toContain('github.com');
    expect(body).not.toContain('v0.');
  });
});
