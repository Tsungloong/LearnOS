import { describe, expect, it } from 'vitest';
import { preserveLegacyCss, restoreLegacyCss } from '../vite.config';

async function transform(plugin: ReturnType<typeof preserveLegacyCss>, html: string): Promise<string> {
  const transformIndexHtml = plugin.transformIndexHtml;
  if (!transformIndexHtml || typeof transformIndexHtml !== 'object') return html;
  return (transformIndexHtml.handler as any)(html, { filename: 'browser-viewer.html', path: '/browser-viewer.html' }) as string;
}

describe('legacy CSS preservation plugin', () => {
  it('preserves theme stylesheet links regardless of id/href attribute order', async () => {
    const html = [
      '<link rel="stylesheet" id="themeSheet" href="themes/swiss-grid.css">',
      '<link rel="stylesheet" href="styles.css">',
      '<link rel="stylesheet" href="./assets/app.css">',
    ].join('\n');

    const preserved = await transform(preserveLegacyCss(), html);
    expect(preserved).toContain('<!--HANA_CSS:<link rel="stylesheet" id="themeSheet" href="themes/swiss-grid.css">-->');
    expect(preserved).toContain('<!--HANA_CSS:<link rel="stylesheet" href="styles.css">-->');
    expect(preserved).toContain('<link rel="stylesheet" href="./assets/app.css">');

    const restored = await transform(restoreLegacyCss(), preserved);
    expect(restored).toContain('<link rel="stylesheet" id="themeSheet" href="themes/swiss-grid.css">');
    expect(restored).toContain('<link rel="stylesheet" href="styles.css">');
  });
});
