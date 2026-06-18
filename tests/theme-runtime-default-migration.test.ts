// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import registry from '../desktop/src/shared/theme-registry';

function installMatchMedia(matches = false) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
}

async function importRuntimeTheme() {
  vi.resetModules();
  await import('../desktop/src/shared/theme');
}

describe('runtime theme default migration', () => {
  beforeEach(() => {
    document.head.innerHTML = '<link id="themeSheet" href="themes/warm-paper.css">';
    document.body.className = '';
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
    installMatchMedia(false);
  });

  it('migrates the legacy warm-paper default to the current Swiss Grid default once', async () => {
    localStorage.setItem(registry.STORAGE_KEY, 'warm-paper');

    await importRuntimeTheme();

    expect(document.documentElement.getAttribute('data-theme')).toBe(registry.DEFAULT_THEME);
    expect(localStorage.getItem(registry.STORAGE_KEY)).toBe(registry.DEFAULT_THEME);
    expect((document.getElementById('themeSheet') as HTMLLinkElement).href).toContain('themes/swiss-grid.css');
  });

  it('keeps a later explicit warm-paper choice after the migration marker exists', async () => {
    localStorage.setItem('hana-theme-default-migration', registry.DEFAULT_THEME);
    localStorage.setItem(registry.STORAGE_KEY, 'warm-paper');

    await importRuntimeTheme();

    expect(document.documentElement.getAttribute('data-theme')).toBe('warm-paper');
    expect(localStorage.getItem(registry.STORAGE_KEY)).toBe('warm-paper');
  });

  it('claims a generated theme stylesheet link without an id before switching themes', async () => {
    document.head.innerHTML = '<link rel="stylesheet" crossorigin href="./assets/swiss-grid-abc123.css">';
    localStorage.setItem('hana-theme-default-migration', registry.DEFAULT_THEME);
    localStorage.setItem(registry.STORAGE_KEY, 'warm-paper');

    await importRuntimeTheme();

    const sheet = document.getElementById('themeSheet') as HTMLLinkElement;
    expect(sheet).toBeTruthy();
    expect(sheet.href).toContain('themes/warm-paper.css');
    expect(document.documentElement.getAttribute('data-theme')).toBe('warm-paper');
  });
});
