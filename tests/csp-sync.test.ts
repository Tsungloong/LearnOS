import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import vm from 'node:vm';
import { loadConfigFromFile, type Plugin, type PluginOption } from 'vite';

/**
 * CSP 双源同步检查：
 * 确保 vite.config.ts 中的 CSP_PROFILES 与 HTML 源文件中的 meta tag 保持一致。
 * 如果测试失败，说明有人改了 CSP_PROFILES 但忘了同步 HTML 源文件（或反之）。
 */

// 从 vite.config.ts 源码中提取 CSP_PROFILES（不 import，避免引入 Vite 依赖）
function extractCspProfiles(): Record<string, string> {
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'vite.config.ts'), 'utf-8');
  const profiles: Record<string, string> = {};

  // 匹配 'filename.html': "csp-value" 或 'filename.html':\n    "csp-value"
  const re = /'([^']+\.html)':\s*\n?\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    profiles[m[1]] = m[2];
  }
  return profiles;
}

// 从 HTML 文件中提取 CSP content 属性值
function extractHtmlCsp(htmlPath: string): string | null {
  const html = fs.readFileSync(htmlPath, 'utf-8');
  const m = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/s);
  return m ? m[1] : null;
}

// 标准化 CSP：去除末尾分号，排序指令
function normalizeCsp(csp: string): string {
  return csp
    .split(';')
    .map(d => d.trim())
    .filter(Boolean)
    .sort()
    .join('; ');
}

function renderRuntimeConnectionCsp(hostname: string, host: string): string {
  const src = fs.readFileSync(
    path.resolve(__dirname, '..', 'desktop', 'src', 'modules', 'connection-csp.js'),
    'utf-8',
  );
  let written = '';
  const context = {
    URL,
    document: {
      write(value: string) {
        written += value;
      },
    },
    localStorage: {
      getItem() {
        return null;
      },
    },
    window: {
      location: { hostname, host },
    },
  };
  vm.runInNewContext(src, context);
  const match = written.match(/content="([^"]+)"/);
  if (!match) throw new Error(`runtime CSP meta tag was not written: ${written}`);
  return match[1].replace(/&quot;/g, '"');
}

function extractCspFromHtml(html: string): string {
  const match = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/s);
  if (!match) throw new Error(`CSP meta tag was not found: ${html.slice(0, 500)}`);
  return match[1];
}

function isPlugin(candidate: PluginOption | null | undefined): candidate is Plugin {
  return Boolean(
    candidate &&
      typeof candidate === 'object' &&
      !Array.isArray(candidate) &&
      'name' in candidate,
  );
}

function flattenPlugins(options: readonly PluginOption[] | undefined): Plugin[] {
  const plugins: Plugin[] = [];
  for (const option of options || []) {
    if (Array.isArray(option)) {
      plugins.push(...flattenPlugins(option));
    } else if (isPlugin(option)) {
      plugins.push(option);
    }
  }
  return plugins;
}

describe('CSP sync', () => {
  const profiles = extractCspProfiles();
  const htmlDir = path.resolve(__dirname, '..', 'desktop', 'src');

  it('should have extracted all 8 profiles', () => {
    expect(Object.keys(profiles)).toHaveLength(8);
  });

  for (const [filename, profileCsp] of Object.entries(profiles)) {
    it(`${filename}: HTML source matches CSP_PROFILES`, () => {
      if (filename === 'index.html' || filename === 'settings.html') {
        const html = fs.readFileSync(path.join(htmlDir, filename), 'utf-8');
        expect(html).toContain('modules/connection-csp.js');
        expect(extractHtmlCsp(path.join(htmlDir, filename))).toBeNull();
        return;
      }
      const htmlPath = path.join(htmlDir, filename);
      const htmlCsp = extractHtmlCsp(htmlPath);
      expect(htmlCsp).not.toBeNull();
      expect(normalizeCsp(htmlCsp!)).toBe(normalizeCsp(profileCsp));
    });
  }

  it('desktop index CSP is not widened to all remote origins', () => {
    const indexCsp = profiles['index.html'];
    const runtimeCsp = fs.readFileSync(path.join(htmlDir, 'modules', 'connection-csp.js'), 'utf-8');

    expect(indexCsp).toBeTruthy();
    expect(indexCsp).not.toMatch(/connect-src[^;]*\shttp:(?:\s|;|$)/);
    expect(indexCsp).not.toMatch(/connect-src[^;]*\shttps:(?:\s|;|$)/);
    expect(indexCsp).not.toMatch(/connect-src[^;]*\sws:(?:\s|;|$)/);
    expect(indexCsp).not.toMatch(/connect-src[^;]*\swss:(?:\s|;|$)/);
    expect(runtimeCsp).toContain('activeServerConnectionId');
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\shttp:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\shttps:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\sws:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\swss:(?:\s|;|$)/);
  });

  it('settings window uses the same dynamic scoped connection CSP as the desktop index', () => {
    const html = fs.readFileSync(path.join(htmlDir, 'settings.html'), 'utf-8');
    const runtimeCsp = fs.readFileSync(path.join(htmlDir, 'modules', 'connection-csp.js'), 'utf-8');

    expect(html).toContain('modules/connection-csp.js');
    expect(extractHtmlCsp(path.join(htmlDir, 'settings.html'))).toBeNull();
    expect(runtimeCsp).toContain('activeServerConnectionId');
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\shttp:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\shttps:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\sws:(?:\s|;|$)/);
    expect(runtimeCsp).not.toMatch(/connect-src[^;]*\swss:(?:\s|;|$)/);
  });

  it('desktop dev runtime CSP allows Vite blob workers without widening script-src', () => {
    const csp = renderRuntimeConnectionCsp('localhost', 'localhost:5173');

    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*blob:/);
  });

  it('Vite dev CSP profiles allow Vite blob workers without widening script-src', async () => {
    const root = path.resolve(__dirname, '..');
    const loaded = await loadConfigFromFile(
      { command: 'serve', mode: 'development' },
      path.join(root, 'vite.config.ts'),
    );
    const plugin = flattenPlugins(loaded?.config.plugins).find(
      candidate => candidate.name === 'hana-inject-csp',
    );
    const transformIndexHtml = plugin?.transformIndexHtml;
    if (
      !transformIndexHtml ||
      typeof transformIndexHtml !== 'object' ||
      typeof transformIndexHtml.handler !== 'function'
    ) {
      throw new Error('hana-inject-csp plugin was not loaded');
    }

    const htmlPath = path.join(htmlDir, 'quick-chat.html');
    const html = fs.readFileSync(htmlPath, 'utf-8');
    const transformed = await transformIndexHtml.handler.call({} as any, html, {
      filename: htmlPath,
      path: '/quick-chat.html',
      server: undefined,
      bundle: undefined,
      chunk: undefined,
      originalUrl: '/quick-chat.html',
    });
    const csp = extractCspFromHtml(String(transformed));

    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*blob:/);
  });

  it('Vite dev PWA static middleware does not shadow asset module imports', async () => {
    const root = path.resolve(__dirname, '..');
    const loaded = await loadConfigFromFile(
      { command: 'serve', mode: 'development' },
      path.join(root, 'vite.config.ts'),
    );
    const plugin = flattenPlugins(loaded?.config.plugins).find(
      candidate => candidate.name === 'hana-serve-mobile-pwa-static-files',
    );
    if (!plugin || typeof plugin.configureServer !== 'function') {
      throw new Error('hana-serve-mobile-pwa-static-files plugin was not loaded');
    }

    const middlewares: Array<(
      req: { url?: string },
      res: { statusCode?: number; setHeader: (name: string, value: string) => void; end: (data?: unknown) => void },
      next: (error?: unknown) => void,
    ) => void> = [];
    plugin.configureServer.call(plugin, {
      middlewares: {
        use(handler: typeof middlewares[number]) {
          middlewares.push(handler);
        },
      },
    } as any);

    const result = await new Promise<'next' | 'served' | 'error'>((resolve) => {
      middlewares[0](
        { url: '/icon.png?import' },
        {
          setHeader() {},
          end() {
            resolve('served');
          },
        },
        (error) => resolve(error ? 'error' : 'next'),
      );
    });

    expect(result).toBe('next');
  });
});
