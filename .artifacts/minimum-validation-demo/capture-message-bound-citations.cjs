const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const outputDir = path.join(__dirname, 'message-bound-citations');
const targetUrl = process.env.LEARNOS_CAPTURE_URL || 'http://127.0.0.1:5173/index.html';
const consoleEvents = [];
const runtimeEvents = [];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(window, expression, label, timeoutMs = 20_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await window.webContents.executeJavaScript(expression, true);
    if (value) return value;
    await wait(200);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function injectScenario(window) {
  return window.webContents.executeJavaScript(`
    (async () => {
      const appSource = await (await fetch('/react/App.tsx')).text();
      const storeMarker = '/react/stores/index.ts';
      const markerIndex = appSource.indexOf(storeMarker);
      if (markerIndex < 0) throw new Error('Could not resolve the app store module URL');
      const storeUrlStart = appSource.lastIndexOf('"', markerIndex) + 1;
      const storeUrlEnd = appSource.indexOf('"', markerIndex);
      const storeUrl = appSource.slice(storeUrlStart, storeUrlEnd);
      const [{ useStore }, { educationApi }] = await Promise.all([
        import(storeUrl),
        import('/react/hooks/use-education-api.ts'),
      ]);
      window.__LEARNOS_APP_STORE__ = useStore;

      const sourceDefinitions = [
        {
          title: '气压与沸点｜课程讲义',
          filename: 'pressure-and-boiling.md',
          content: '液体沸腾发生在饱和蒸气压等于外界气压时。标准大气压下，纯水约在摄氏 100 度沸腾；外界气压降低时，沸点也随之降低。',
          query: '标准大气压 纯水 沸点',
        },
        {
          title: '高海拔烹饪｜实验记录',
          filename: 'high-altitude-cooking.md',
          content: '高海拔地区气压较低，水会在低于摄氏 100 度时沸腾。虽然水更早沸腾，但沸水温度更低，因此炖煮食物通常需要更长时间。',
          query: '高海拔 炖煮 时间',
        },
      ];

      let listed = await educationApi.listSources('self');
      const sources = [];
      for (const definition of sourceDefinitions) {
        let source = listed.items.find((item) => item.title === definition.title && item.status === 'ready');
        if (!source) {
          const created = await educationApi.createSource({
            studentId: 'self',
            title: definition.title,
            input: {
              kind: 'inline_text',
              content: definition.content,
              filename: definition.filename,
              mediaType: 'text/markdown',
            },
            parseNow: true,
          });
          source = created.source;
          listed = await educationApi.listSources('self');
        }
        const searched = await educationApi.searchSources({
          studentId: 'self',
          query: definition.query,
          sourceIds: [source.sourceId],
          limit: 1,
          minScore: 0,
        });
        if (!searched.results[0]?.ref) {
          throw new Error('No exact capture ref for ' + definition.title);
        }
        sources.push({ source, ref: searched.results[0].ref });
      }

      const [pressure, altitude] = sources;
      const sessionA = '/capture/trustworthy-grounded-dialogue-a.jsonl';
      const sessionB = '/capture/trustworthy-grounded-dialogue-b.jsonl';
      const now = Date.now();
      const message = (data) => ({ type: 'message', data });
      const textBlock = (html) => [{ type: 'text', html }];
      const sessionMeta = (path, title, firstMessage, messageCount, offset) => ({
        path,
        title,
        firstMessage,
        modified: new Date(now - offset).toISOString(),
        revision: null,
        messageCount,
        agentId: 'learnos',
        agentName: 'LearnOS 导师',
        cwd: null,
      });

      const itemsA = [
        message({
          id: 'a-old-ungrounded',
          sourceEntryId: 'entry-a-old-ungrounded',
          role: 'assistant',
          blocks: textBlock('<p>把材料放进来后，我们可以逐条核对结论和依据。</p>'),
          timestamp: now - 360_000,
        }),
        message({
          id: 'u-pressure',
          sourceEntryId: 'entry-u-pressure',
          role: 'user',
          text: '为什么标准大气压下水约在 100°C 沸腾？',
          textHtml: '<p>为什么标准大气压下水约在 100°C 沸腾？</p>',
          timestamp: now - 300_000,
        }),
        message({
          id: 'a-pressure',
          sourceEntryId: 'entry-a-pressure',
          role: 'assistant',
          blocks: textBlock('<p>因为液体沸腾的条件是饱和蒸气压等于外界气压；在标准大气压这个边界条件下，纯水达到该平衡时约为 100°C。</p>'),
          learnOSSourceRefs: [pressure.ref],
          timestamp: now - 240_000,
        }),
        message({
          id: 'u-altitude',
          sourceEntryId: 'entry-u-altitude',
          role: 'user',
          text: '那为什么高海拔已经沸腾，炖煮反而更慢？',
          textHtml: '<p>那为什么高海拔已经沸腾，炖煮反而更慢？</p>',
          timestamp: now - 180_000,
        }),
        message({
          id: 'a-altitude',
          sourceEntryId: 'entry-a-altitude',
          role: 'assistant',
          blocks: textBlock('<p>高海拔气压低，水会更早沸腾，但此时沸水温度也更低；食物获得热量的速度受限，所以通常需要延长炖煮时间。</p>'),
          learnOSSourceRefs: [altitude.ref],
          timestamp: now - 120_000,
        }),
      ];
      const itemsB = [
        message({
          id: 'u-session-b',
          sourceEntryId: 'entry-u-session-b',
          role: 'user',
          text: '帮我整理明天的复习计划。',
          textHtml: '<p>帮我整理明天的复习计划。</p>',
          timestamp: now - 60_000,
        }),
        message({
          id: 'a-session-b',
          sourceEntryId: 'entry-a-session-b',
          role: 'assistant',
          blocks: textBlock('<p>可以先用 20 分钟回忆概念，再用 20 分钟做题，最后留 10 分钟复盘错因。</p>'),
          timestamp: now - 30_000,
        }),
      ];
      const captureModel = {
        id: 'capture-model',
        name: '本地验收模型',
        provider: 'capture',
        isCurrent: true,
        input: ['text'],
      };

      useStore.setState({
        connected: true,
        wsState: 'connected',
        statusKey: 'status.connected',
        welcomeVisible: false,
        currentTab: 'chat',
        activePanel: null,
        previewOpen: false,
        currentSessionPath: sessionA,
        sessions: [
          sessionMeta(sessionA, '可信研学：气压与沸点', '为什么标准大气压下水约在 100°C 沸腾？', itemsA.length, 1_000),
          sessionMeta(sessionB, '普通对话：复习计划', '帮我整理明天的复习计划。', itemsB.length, 2_000),
        ],
        chatSessions: {
          [sessionA]: { items: itemsA, hasMore: false, loadingMore: false, revision: null },
          [sessionB]: { items: itemsB, hasMore: false, loadingMore: false, revision: null },
        },
        sessionModelsByPath: {
          [sessionA]: captureModel,
          [sessionB]: captureModel,
        },
        models: [captureModel],
        currentModel: { id: captureModel.id, provider: captureModel.provider },
        modelCatalogState: 'ready',
        modelCatalogError: null,
        streamingSessions: [],
        eduSources: sources.map((item) => item.source),
        selectedSourceIds: sources.map((item) => item.source.sourceId),
        educationFetchState: 'ready',
        educationError: null,
        activeSourceId: null,
        activeSourceRef: null,
        lastTurnRefs: [pressure.ref, altitude.ref],
      });

      window.__LEARNOS_CITATION_CAPTURE__ = {
        sessionA,
        sessionB,
        pressure,
        altitude,
      };
      return {
        sessionA,
        sessionB,
        sources: sources.map((item) => ({
          sourceId: item.source.sourceId,
          title: item.source.title,
          chunkId: item.ref.chunkId,
        })),
      };
    })()
  `, true);
}

async function snapshotState(window, label) {
  return window.webContents.executeJavaScript(`
    (() => {
      const visible = (node) => {
        if (!node || node.getClientRects().length === 0) return false;
        const style = window.getComputedStyle(node);
        return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0;
      };
      const messageRows = [...document.querySelectorAll('[data-message-id]')].filter(visible).map((row) => ({
        id: row.getAttribute('data-message-id'),
        text: (row.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 260),
        citationCount: row.querySelectorAll('.learnos-citation-chip').length,
        regenerateVisible: [...row.querySelectorAll('button')].some((button) => visible(button) && /重新生成|regenerate/i.test(button.title || button.getAttribute('aria-label') || '')),
        editVisible: [...row.querySelectorAll('button')].some((button) => visible(button) && /编辑|edit/i.test(button.title || button.getAttribute('aria-label') || '')),
      }));
      const activeRef = window.__LEARNOS_CITATION_CAPTURE__
        ? document.querySelector('.learnos-reader-chunk.hit')?.getAttribute('data-chunk-id') || null
        : null;
      return {
        label: ${JSON.stringify(label)},
        bodyText: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1800),
        messageRows,
        currentSessionTitle: document.querySelector('.learnos-workspace') ? document.title : null,
        visibleCitationCount: [...document.querySelectorAll('.learnos-citation-chip')].filter(visible).length,
        evidenceSummary: (document.querySelector('.learnos-evidence-summary')?.innerText || '').replace(/\\s+/g, ' ').trim(),
        readerTitle: (document.querySelector('.learnos-reader-header h2')?.textContent || '').trim() || null,
        readerResolution: document.querySelector('.learnos-reader-chunk.hit') ? 'exact' : null,
        readerHitChunkId: activeRef,
        errorOverlay: Boolean(document.querySelector('vite-error-overlay')),
      };
    })()
  `, true);
}

async function capture(window, filename, label, report) {
  await window.webContents.executeJavaScript(`
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  `, true);
  await wait(1000);
  const state = await snapshotState(window, label);
  const image = await window.webContents.capturePage();
  fs.writeFileSync(path.join(outputDir, filename), image.toPNG());
  report.captures.push({ filename, state });
}

async function setSession(window, key) {
  await window.webContents.executeJavaScript(`
    (async () => {
      const useStore = window.__LEARNOS_APP_STORE__;
      if (!useStore) throw new Error('App store capture handle is unavailable');
      const capture = window.__LEARNOS_CITATION_CAPTURE__;
      useStore.setState({
        currentSessionPath: capture[${JSON.stringify(key)}],
        activeSourceId: null,
        activeSourceRef: null,
      });
    })()
  `, true);
}

async function clickCitation(window, index) {
  return window.webContents.executeJavaScript(`
    (() => {
      const chips = [...document.querySelectorAll('.learnos-citation-chip')]
        .filter((node) => node.offsetParent !== null);
      const chip = chips[${index}];
      if (!chip) return { clicked: false, count: chips.length };
      const label = chip.getAttribute('aria-label');
      chip.click();
      return { clicked: true, label, count: chips.length };
    })()
  `, true);
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  await app.whenReady();

  const window = new BrowserWindow({
    width: 1600,
    height: 1000,
    show: true,
    backgroundColor: '#f4f2ed',
    webPreferences: {
      partition: `learnos-message-citation-${Date.now()}`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    consoleEvents.push({ level, message, line, sourceId });
  });
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    runtimeEvents.push({ type: 'did-fail-load', errorCode, errorDescription, validatedURL });
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    runtimeEvents.push({ type: 'render-process-gone', details });
  });
  window.on('unresponsive', () => runtimeEvents.push({ type: 'unresponsive' }));

  const report = {
    capturedAt: new Date().toISOString(),
    targetUrl,
    scenario: null,
    interactions: [],
    captures: [],
    consoleEvents,
    runtimeEvents,
  };

  try {
    await window.loadURL(targetUrl);
    await waitFor(window, `Boolean(document.querySelector('.learnos-workspace'))`, 'LearnOS workspace');
    await wait(1500);
    report.scenario = await injectScenario(window);
    try {
      await waitFor(window, `document.querySelectorAll('.learnos-citation-chip').length === 2`, 'two message-bound citation chips');
    } catch (error) {
      const diagnostic = await window.webContents.executeJavaScript(`
        (async () => {
          const useStore = window.__LEARNOS_APP_STORE__;
          if (!useStore) throw new Error('App store capture handle is unavailable');
          const state = useStore.getState();
          return {
            bodyText: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 3000),
            chipCount: document.querySelectorAll('.learnos-citation-chip').length,
            currentSessionPath: state.currentSessionPath,
            welcomeVisible: state.welcomeVisible,
            currentTab: state.currentTab,
            selectedSourceIds: state.selectedSourceIds,
            sessionPaths: Object.keys(state.chatSessions || {}),
            currentItems: state.currentSessionPath ? state.chatSessions[state.currentSessionPath]?.items : null,
            models: state.models,
            sessionModel: state.currentSessionPath ? state.sessionModelsByPath[state.currentSessionPath] : null,
            errorOverlay: Boolean(document.querySelector('vite-error-overlay')),
          };
        })()
      `, true);
      fs.writeFileSync(path.join(outputDir, 'failure-diagnostic.json'), `${JSON.stringify({
        error: error.message,
        scenario: report.scenario,
        diagnostic,
        consoleEvents,
        runtimeEvents,
      }, null, 2)}\n`, 'utf8');
      throw error;
    }

    await window.webContents.executeJavaScript(`
      (() => {
        const handle = document.querySelector('.learnos-evidence-handle');
        if (handle && handle.getAttribute('aria-expanded') !== 'true') handle.click();
      })()
    `, true);
    await waitFor(window, `document.querySelector('.learnos-evidence-summary')?.offsetParent !== null`, 'evidence summary');
    await capture(window, '01-session-a-message-evidence.png', 'session-a-message-evidence', report);

    const historyClick = await clickCitation(window, 0);
    report.interactions.push({ id: 'history-citation-click', ...historyClick });
    await waitFor(window, `Boolean(document.querySelector('.learnos-reader-chunk.hit'))`, 'historical exact reader hit');
    await capture(window, '02-history-chip-reader-a.png', 'history-chip-reader-a', report);

    await setSession(window, 'sessionB');
    await waitFor(window, `document.querySelector('[data-message-id="a-session-b"]')?.offsetParent !== null`, 'session B transcript');
    await capture(window, '03-session-b-no-leak.png', 'session-b-no-leak', report);

    await setSession(window, 'sessionA');
    await waitFor(window, `document.querySelector('[data-message-id="a-altitude"]')?.offsetParent !== null`, 'session A restored transcript');
    const latestClick = await clickCitation(window, 1);
    report.interactions.push({ id: 'latest-citation-click-after-a-b-a', ...latestClick });
    await waitFor(window, `Boolean(document.querySelector('.learnos-reader-chunk.hit'))`, 'latest exact reader hit after A-B-A');
    await capture(window, '04-session-a-return-reader-b.png', 'session-a-return-reader-b', report);

    fs.writeFileSync(path.join(outputDir, 'state.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(`${JSON.stringify({
      outputDir: path.relative(root, outputDir),
      captures: report.captures.map((item) => ({
        filename: item.filename,
        visibleCitationCount: item.state.visibleCitationCount,
        evidenceSummary: item.state.evidenceSummary,
        readerTitle: item.state.readerTitle,
        readerResolution: item.state.readerResolution,
        errorOverlay: item.state.errorOverlay,
      })),
      interactions: report.interactions,
      consoleEventCount: consoleEvents.length,
      runtimeEventCount: runtimeEvents.length,
    }, null, 2)}\n`);
  } finally {
    window.destroy();
    await app.quit();
  }
}

main().catch((error) => {
  console.error(error);
  app.exit(1);
});
