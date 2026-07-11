const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const outputDir = path.join(__dirname, 'live-capture');
const targetUrl = process.env.LEARNOS_CAPTURE_URL || 'http://127.0.0.1:5173/index.html';
const consoleEvents = [];
const runtimeEvents = [];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function snapshotState(window) {
  return window.webContents.executeJavaScript(`
    (() => {
      const buttonDetails = [...document.querySelectorAll('button')]
        .filter((button) => button.offsetParent !== null)
        .map((button) => ({
          label: (button.innerText || button.getAttribute('aria-label') || '').trim(),
          dataTab: button.getAttribute('data-tab'),
          className: String(button.className || ''),
        }))
        .filter((button) => Boolean(button.label));
      const workspace = document.querySelector('.learnos-workspace');
      const mainContent = document.querySelector('.main-content');
      return {
        title: document.title,
        bodyText: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1200),
        hasWorkspace: Boolean(workspace),
        workspaceRect: workspace ? workspace.getBoundingClientRect().toJSON() : null,
        visibleButtons: buttonDetails,
        mainChildren: mainContent ? [...mainContent.children].map((node) => ({
          tag: node.tagName,
          className: String(node.className || ''),
          id: node.id || null,
        })) : [],
        frames: [...document.querySelectorAll('iframe')].map((frame) => ({
          src: frame.getAttribute('src'),
          title: frame.getAttribute('title'),
          className: String(frame.className || ''),
        })),
        errorOverlay: Boolean(document.querySelector('vite-error-overlay')),
      };
    })()
  `, true);
}

async function clickLearnOS(window) {
  return window.webContents.executeJavaScript(`
    (() => {
      const button = [...document.querySelectorAll('button')].find((node) => {
        const label = (node.innerText || node.getAttribute('aria-label') || '').trim();
        return node.offsetParent !== null && /learnos/i.test(label);
      });
      if (!button) return { clicked: false, reason: 'button-not-found' };
      const label = (button.innerText || button.getAttribute('aria-label') || '').trim();
      button.click();
      return { clicked: true, label };
    })()
  `, true);
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  await app.whenReady();

  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    backgroundColor: '#f4f2ed',
    webPreferences: {
      partition: `learnos-capture-${Date.now()}`,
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

  try {
    await window.loadURL(targetUrl);
    await wait(2500);
    const before = await snapshotState(window);
    const beforeImage = await window.webContents.capturePage();
    fs.writeFileSync(path.join(outputDir, '01-before-click.png'), beforeImage.toPNG());

    const click = await clickLearnOS(window);
    await wait(2500);
    const after = await snapshotState(window);
    const afterImage = await window.webContents.capturePage();
    fs.writeFileSync(path.join(outputDir, '02-after-learnos-click.png'), afterImage.toPNG());

    const report = {
      capturedAt: new Date().toISOString(),
      targetUrl,
      before,
      click,
      after,
      consoleEvents,
      runtimeEvents,
    };
    fs.writeFileSync(path.join(outputDir, 'state.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(`${JSON.stringify({
      outputDir: path.relative(root, outputDir),
      before: { hasWorkspace: before.hasWorkspace, errorOverlay: before.errorOverlay },
      click,
      after: { hasWorkspace: after.hasWorkspace, errorOverlay: after.errorOverlay },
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
