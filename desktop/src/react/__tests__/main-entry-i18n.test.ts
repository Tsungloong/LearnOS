import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('main renderer entry i18n bootstrap', () => {
  it('loads the Chinese locale before mounting React', () => {
    const source = fs.readFileSync(path.resolve('desktop/src/main.tsx'), 'utf-8');
    const loadIndex = source.indexOf("await window.i18n.load('zh-CN')");
    const mountIndex = source.indexOf('createRoot(el).render(<App />)');

    expect(loadIndex).toBeGreaterThan(-1);
    expect(mountIndex).toBeGreaterThan(-1);
    expect(loadIndex).toBeLessThan(mountIndex);
  });
});
