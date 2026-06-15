import { createRoot } from 'react-dom/client';
import App from './react/App';

declare global {
  interface Window {
    i18n?: {
      locale: string;
      load(locale: string): Promise<void>;
    };
  }
}

function markLaunch(event: string, details?: unknown) {
  if (details === undefined) {
    console.info(`[hana-launch] ${event}`);
  } else {
    console.info(`[hana-launch] ${event}`, details);
  }
}

markLaunch('renderer-entry');

window.addEventListener('securitypolicyviolation', (event) => {
  markLaunch('securitypolicyviolation', JSON.stringify({
    blockedURI: event.blockedURI,
    violatedDirective: event.violatedDirective,
    effectiveDirective: event.effectiveDirective,
    originalPolicy: event.originalPolicy,
    disposition: event.disposition,
    sourceFile: event.sourceFile,
    lineNumber: event.lineNumber,
    columnNumber: event.columnNumber,
  }));
});

async function mountApp() {
  if (window.i18n) {
    try {
      await window.i18n.load('zh-CN');
      markLaunch('i18n-bootstrap-ready', JSON.stringify({ locale: window.i18n.locale }));
    } catch (err) {
      markLaunch('i18n-bootstrap-failed', err instanceof Error ? err.message : String(err));
    }
  }

  const el = document.getElementById('react-root');
  if (el) {
    markLaunch('root-mount-start');
    createRoot(el).render(<App />);
    markLaunch('root-mounted');
  } else {
    markLaunch('react-root-missing');
  }
}

void mountApp();
